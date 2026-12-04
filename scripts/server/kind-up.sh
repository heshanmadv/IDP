#!/usr/bin/env bash
# Creates the kind cluster "idp" and caps its CPU/RAM so it cannot starve other users.
# Run ON THE SERVER from the folder that holds kind-config.yaml:  bash kind-up.sh
# Override limits:  MEM=8g CPUS=4 bash kind-up.sh
# Free RAM on this server varies a lot (5-26 GB seen), so the default stays moderate.
set -euo pipefail

export PATH="$HOME/idp/bin:$PATH"
MEM="${MEM:-6g}"
CPUS="${CPUS:-3}"
CONFIG="${CONFIG:-$HOME/idp/kind-config.yaml}"
NODE="idp-control-plane"

command -v kind >/dev/null || { echo "kind not found - run install-tools.sh first"; exit 1; }
docker info >/dev/null 2>&1 || { echo "docker not usable without sudo - tell me and we will adjust"; exit 1; }
[ -f "$CONFIG" ] || { echo "missing $CONFIG"; exit 1; }

if kind get clusters 2>/dev/null | grep -qx idp; then
  echo "cluster 'idp' already exists - not touching it."
else
  kind create cluster --config "$CONFIG"
fi

# hard cap on the node container (memory-swap = memory means no swapping on top)
docker update --memory "$MEM" --memory-swap "$MEM" --cpus "$CPUS" "$NODE" >/dev/null
echo "capped $NODE at ${MEM} RAM / ${CPUS} CPUs"

kubectl config use-context kind-idp >/dev/null
kubectl wait --for=condition=Ready node --all --timeout=180s
echo
kubectl get nodes -o wide
echo
kubectl get pods -A
