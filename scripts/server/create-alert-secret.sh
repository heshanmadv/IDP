#!/usr/bin/env bash
# Connects the alerts to a Discord channel. Run ON THE SERVER; run it again to use another channel.
# You type the address; it is not written to disk and does not appear in the process list.
set -euo pipefail
export PATH="$HOME/idp/bin:$PATH"

read -rs -p "Discord webhook address (stays hidden): " url; echo
url="${url//[[:space:]]/}"
[[ "$url" =~ ^https://((ptb|canary)\.)?discord(app)?\.com/api/webhooks/[0-9]+/[A-Za-z0-9_-]+$ ]] ||
  { echo "this is not a Discord webhook address - nothing changed"; exit 1; }

# Whoever has the address can write to the channel, so curl reads it from a pipe.
printf 'url = "%s"\n' "$url" |
  curl -fsS -m 20 -o /dev/null -K - -H 'Content-Type: application/json' \
    -d '{"content":"The platform can send messages to this channel."}' ||
  { echo "Discord did not accept the test message - nothing changed"; exit 1; }
echo "test message sent - look at the channel"

k() { kubectl --context kind-idp -n monitoring "$@"; }
printf '%s' "$url" |
  k create secret generic alert-messages --from-file=url=/dev/stdin --dry-run=client -o yaml |
  k apply --server-side --force-conflicts -f -
