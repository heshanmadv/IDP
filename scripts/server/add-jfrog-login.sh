#!/usr/bin/env bash
# Lets the cluster pull images from JFrog. Run ON THE SERVER:
#   bash add-jfrog-login.sh <company>.jfrog.io
# Use a JFrog user that may only read. The token does not appear in the process list.
set -euo pipefail
export PATH="$HOME/idp/bin:$PATH"
host="${1:?Usage: add-jfrog-login.sh <company>.jfrog.io}"
[[ "$host" != */* ]] || { echo "Only the host name, without https:// or a folder"; exit 1; }

k() { kubectl --context kind-idp "$@"; }

teams="$(k get namespaces -l idp.io/type=team -o name | cut -d/ -f2)"
[ -n "$teams" ] || { echo "no team namespaces - run terraform apply first"; exit 1; }

read -r  -p "JFrog user name  : " user
read -rs -p "JFrog token      : " token; echo
user="${user//[[:space:]]/}"
token="${token//[[:space:]]/}"
[ -n "$user" ] && [ -n "$token" ] || { echo "empty value - nothing changed"; exit 1; }

# A temporary folder, so that this does not change ~/.docker
DOCKER_CONFIG="$(mktemp -d)"
export DOCKER_CONFIG
trap 'rm -rf "$DOCKER_CONFIG"' EXIT
printf '%s' "$token" | docker login "$host" -u "$user" --password-stdin > /dev/null 2>&1 ||
  { echo "$host refused this user or token - nothing changed"; exit 1; }

auth="$(printf '%s:%s' "$user" "$token" | base64 -w0)"
for team in $teams; do
  printf '{"auths":{"%s":{"auth":"%s"}}}' "$host" "$auth" |
    k -n "$team" create secret generic idp-registry-jfrog --type=kubernetes.io/dockerconfigjson \
      --from-file=.dockerconfigjson=/dev/stdin --dry-run=client -o yaml |
    k apply --server-side --force-conflicts -f -
done
