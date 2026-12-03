#!/usr/bin/env bash
# Removes ONLY the kind cluster "idp" (its containers, volumes and kubeconfig entry).
# Other Docker containers/images on the server are not touched.
set -euo pipefail
export PATH="$HOME/idp/bin:$PATH"
kind delete cluster --name idp
