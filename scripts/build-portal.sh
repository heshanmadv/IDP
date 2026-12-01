#!/usr/bin/env bash
# Builds the portal Docker image (idp-portal:local).
# Host build steps must use the same Node major version as the image (node:24).
set -euo pipefail
cd "$(dirname "$0")/../portal"

yarn install --immutable
yarn tsc
yarn build:backend

cd ..
docker compose build portal
echo
echo "Image built: idp-portal:local"
echo "Start it with:  docker compose up -d portal   (stop ./scripts/dev.sh first: both use port 7007)"
