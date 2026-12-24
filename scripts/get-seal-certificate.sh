#!/usr/bin/env bash
# Gets the public certificate that encrypts passwords for the cluster. Run ON THE LAPTOP:
#   IDP_SERVER=<user>@<server> ./scripts/get-seal-certificate.sh
# The certificate is not secret: it can only encrypt. The private key never leaves the cluster.
set -euo pipefail
server="${1:-${IDP_SERVER:-}}"
[ -n "$server" ] || { echo "usage: $0 <user>@<server>   (or set IDP_SERVER)"; exit 1; }
file="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/platform/cluster/sealed-secrets.pem"

certificate="$(ssh "$server" '"$HOME/idp/bin/kubectl" --context kind-idp -n kube-system get secret \
  -l sealedsecrets.bitnami.com/sealed-secrets-key=active -o jsonpath="{.items[0].data.tls\.crt}" | base64 -d')"
case "$certificate" in
  "-----BEGIN CERTIFICATE-----"*) ;;
  *) echo "no certificate found: is the Argo CD application idp-sealed-secrets healthy?"; exit 1 ;;
esac
mkdir -p "$(dirname "$file")"
printf '%s\n' "$certificate" > "$file"
echo "Saved $file. Commit it: idp.sh secrets needs it."
