#!/usr/bin/env bash
# Lets this machine run the VM projects of the IDP. Run ON THE VM, needs no sudo:
#   bash ~/idp-vm/install.sh
# You type the tokens. They are saved in this folder, readable only by your user. Run it again to change them.
set -euo pipefail
umask 077
home="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
organization="${1:-Adaptive-idp}"
export DOCKER_CONFIG="$home/docker" # not ~/.docker, which may belong to something else

for tool in git docker flock crontab; do
  command -v "$tool" > /dev/null || { echo "$tool is missing"; exit 1; }
done
docker info > /dev/null 2>&1 || { echo "Docker does not work for your user"; exit 1; }

chmod 700 "$home"
mkdir -p "$home/projects" "$DOCKER_CONFIG"
[ ! -d "$HOME/.docker/cli-plugins" ] || ln -sfn "$HOME/.docker/cli-plugins" "$DOCKER_CONFIG/cli-plugins"
[[ "$(docker compose pull --help 2>&1)" == *--policy* ]] ||
  { echo "Docker Compose 2.22 or newer is needed. Yours: $(docker compose version 2>&1 | head -n 1)"; exit 1; }

read -r  -p "GitHub user name                                 : " user
read -rs -p "Fine-grained token (read Contents)               : " repo_token; echo
read -rs -p "Classic token with only read:packages            : " image_token; echo
user="${user//[[:space:]]/}"
repo_token="${repo_token//[[:space:]]/}"
image_token="${image_token//[[:space:]]/}"
for v in "$user" "$repo_token" "$image_token"; do
  [ -n "$v" ] || { echo "empty value - nothing changed"; exit 1; }
done

printf '%s' "$image_token" | docker login ghcr.io -u "$user" --password-stdin > /dev/null 2>&1 ||
  { echo "GHCR refused the classic token"; exit 1; }
# Keeps lines that you added, such as VM_ADDRESS.
{
  grep -vE '^(ORGANIZATION|GITHUB_USER|GITHUB_TOKEN)=' "$home/config" 2> /dev/null || true
  printf '%s=%q\n' ORGANIZATION "$organization" GITHUB_USER "$user" GITHUB_TOKEN "$repo_token"
} > "$home/config.new"
mv "$home/config.new" "$home/config"

echo "First run ..."
bash "$home/deploy.sh"

line="*/2 * * * * bash '$home/deploy.sh' >> '$home/deploy.log' 2>&1"
{ crontab -l 2> /dev/null | grep -vF "$home/deploy.sh" || true; echo "$line"; } | crontab -
echo "Done. It now runs every 2 minutes. Log: $home/deploy.log"
