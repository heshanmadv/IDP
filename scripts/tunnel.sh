#!/usr/bin/env bash
# One command for all web UIs. Run ON THE LAPTOP:
#   IDP_SERVER=<user>@<server> ./scripts/tunnel.sh
# Ctrl+C closes everything. After a pod restarts (new deployment), run it again.
set -euo pipefail
server="${1:-${IDP_SERVER:-}}"
[ -n "$server" ] || { echo "usage: $0 <user>@<server>   (or set IDP_SERVER)"; exit 1; }

remote='
trap "kill \$(jobs -p) 2>/dev/null" EXIT
trap "exit 0" INT HUP TERM
fwd() { "$HOME/idp/bin/kubectl" --context kind-idp -n "$1" port-forward "svc/$2" "$3" --address 127.0.0.1 >/dev/null & }
fwd idp        portal             7007:7007
fwd argocd     argocd-server      18080:443
fwd monitoring monitoring-grafana 18030:80
fwd monitoring kps-prometheus     18090:9090
echo "Portal      http://localhost:7007"
echo "Argo CD     https://localhost:18080"
echo "Grafana     http://localhost:18030"
echo "Prometheus  http://localhost:18090"
echo "Ctrl+C to close."
wait
'

opts=(-t -o ExitOnForwardFailure=yes)
for port in 7007 18080 18030 18090; do
  opts+=(-L "127.0.0.1:${port}:127.0.0.1:${port}")
done

exec ssh "${opts[@]}" "$server" "$remote"
