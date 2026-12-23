#!/usr/bin/env bash
# The "idp" command: creates and checks projects from golden paths.
#   ./scripts/idp.sh render ../online-orders
set -euo pipefail
exec node --no-warnings "$(dirname "${BASH_SOURCE[0]}")/../portal/packages/golden-path-engine/bin/idp.js" "$@"
