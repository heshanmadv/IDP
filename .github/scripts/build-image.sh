#!/usr/bin/env bash
# Builds the image of an example, and shows on the summary page of the run why it failed.
#   build-image.sh <image> <Dockerfile>     in the folder of the project
set -uo pipefail
image="$1"
dockerfile="$2"
log="$(mktemp)"

# A download can fail for a moment, so only that is tried a second time.
# Wrong code or a failed test is never tried again.
download='Could not transfer (artifact|metadata)|toomanyrequests|TLS handshake timeout|failed to do request|npm (error|ERR!).*(ECONNRESET|ETIMEDOUT|EAI_AGAIN)'

# Lines of the log as one line, which GitHub needs here.
message() { head -8 | cut -c1-300 | sed 's/%/%25/g' | awk '{ printf "%s%%0A", $0 }'; }

build() { docker build --progress plain -t "$image" -f "$dockerfile" . 2>&1 | tee "$log"; }

build && exit 0
if grep -qE "$download" "$log"; then
  echo "::warning title=A download failed, so the build runs again::$(grep -E "$download" "$log" | message)"
  sleep "${RETRY_SECONDS:-20}"
  build && exit 0
fi
reason="$(grep 'ERROR' "$log" | message || true)"
echo "::error title=The build of $image failed::${reason:-$(tail -8 "$log" | message)}"
exit 1
