#!/usr/bin/env bash
# Creates the Grafana admin Secret with a random password (only if it does not exist). Run ON THE SERVER.
set -euo pipefail
export PATH="$HOME/idp/bin:$PATH"

k() { kubectl --context kind-idp -n monitoring "$@"; }

if k get secret grafana-admin >/dev/null 2>&1; then
  echo "secret grafana-admin already exists - kept"
else
  password="$(od -An -N18 -tx1 /dev/urandom | tr -d ' \n')"
  printf '%s\n' "admin-user=admin" "admin-password=${password}" |
    k create secret generic grafana-admin --from-env-file=/dev/stdin
fi

echo "show the password (do not share it):"
echo "  kubectl -n monitoring get secret grafana-admin -o jsonpath='{.data.admin-password}' | base64 -d; echo"
