#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
docker compose up -d --wait postgres
set -a; source .env; set +a
cd portal && yarn start
