#!/usr/bin/env bash
# Creates/updates the Kubernetes Secret "idp-secrets" in namespace "idp". Run ON THE SERVER.
# You type the values; nothing is written to disk and they do not appear in the process list.
# The database password is generated once and kept on later runs.
set -euo pipefail
export PATH="$HOME/idp/bin:$PATH"

k() { kubectl --context kind-idp -n idp "$@"; }

k get namespace idp >/dev/null || { echo "namespace idp missing - run terraform apply first"; exit 1; }

pg_password="$(k get secret idp-secrets -o jsonpath='{.data.POSTGRES_PASSWORD}' 2>/dev/null | base64 -d || true)"
if [ -z "$pg_password" ]; then
  pg_password="$(od -An -N24 -tx1 /dev/urandom | tr -d ' \n')"
  echo "generated a new database password"
else
  echo "keeping the existing database password"
fi

read -r  -p "GitHub OAuth App client ID     : " client_id
read -rs -p "GitHub OAuth App client secret : " client_secret; echo
read -rs -p "GitHub token for the portal    : " github_token; echo

for v in "$client_id" "$client_secret" "$github_token"; do
  [ -n "$v" ] || { echo "empty value - nothing changed"; exit 1; }
done

# printf is a shell builtin, so the values never show up in "ps"
printf '%s\n' \
  "POSTGRES_USER=backstage" \
  "POSTGRES_PASSWORD=${pg_password}" \
  "AUTH_GITHUB_CLIENT_ID=${client_id//[[:space:]]/}" \
  "AUTH_GITHUB_CLIENT_SECRET=${client_secret//[[:space:]]/}" \
  "GITHUB_TOKEN=${github_token//[[:space:]]/}" |
  k create secret generic idp-secrets --from-env-file=/dev/stdin --dry-run=client -o yaml |
  k apply --server-side --force-conflicts -f -

if k get deployment portal >/dev/null 2>&1; then
  k rollout restart deployment portal
fi
