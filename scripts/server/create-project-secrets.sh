#!/usr/bin/env bash
# Lets the cluster read the private project repositories and images. Run ON THE SERVER.
# You type the values; nothing is written to disk and they do not appear in the process list.
#   1. Argo CD: read access to the repositories of the GitHub organization
#   2. every team namespace: permission to pull private images from GHCR
set -euo pipefail
export PATH="$HOME/idp/bin:$PATH"
organization="${1:-Adaptive-idp}"

k() { kubectl --context kind-idp "$@"; }

teams="$(k get namespaces -l idp.io/type=team -o name | cut -d/ -f2)"
[ -n "$teams" ] || { echo "no team namespaces - run terraform apply first"; exit 1; }

read -r  -p "GitHub user name                                 : " user
read -rs -p "Fine-grained token (read Contents)               : " repo_token; echo
read -rs -p "Classic token with only read:packages            : " image_token; echo
user="${user//[[:space:]]/}"
repo_token="${repo_token//[[:space:]]/}"
image_token="${image_token//[[:space:]]/}"
for v in "$user" "$repo_token" "$image_token"; do
  [ -n "$v" ] || { echo "empty value - nothing changed"; exit 1; }
done

# printf is a shell builtin, so the values never show up in "ps"
printf '%s\n' \
  "type=git" \
  "url=https://github.com/${organization}" \
  "username=${user}" \
  "password=${repo_token}" |
  k -n argocd create secret generic idp-project-repositories --from-env-file=/dev/stdin --dry-run=client -o yaml |
  k label --local -f - argocd.argoproj.io/secret-type=repo-creds -o yaml |
  k apply --server-side --force-conflicts -f -

auth="$(printf '%s:%s' "$user" "$image_token" | base64 -w0)"
for team in $teams; do
  printf '{"auths":{"ghcr.io":{"auth":"%s"}}}' "$auth" |
    k -n "$team" create secret generic idp-registry --type=kubernetes.io/dockerconfigjson \
      --from-file=.dockerconfigjson=/dev/stdin --dry-run=client -o yaml |
    k apply --server-side --force-conflicts -f -
done
