#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
docker compose up -d --wait postgres
set -a; source .env; set +a

# Phase 3: the backend refuses to start without GitHub auth settings
missing=()
for v in AUTH_GITHUB_CLIENT_ID AUTH_GITHUB_CLIENT_SECRET GITHUB_TOKEN; do
  [ -n "${!v:-}" ] || missing+=("$v")
done
if [ ${#missing[@]} -gt 0 ]; then
  echo "ERROR: empty in .env: ${missing[*]}" >&2
  echo "Fill them in first - see docs/setup/phase-3-github.md" >&2
  exit 1
fi

cd portal && yarn start
