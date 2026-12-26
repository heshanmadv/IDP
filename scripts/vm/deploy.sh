#!/usr/bin/env bash
# Deploys every approved VM project with Docker Compose. Runs ON THE VM, started by cron every 2 minutes.
# It reads the same list as Argo CD (idp-projects) and pulls changes, so nothing has to reach this VM.
#   healthy     -> the new version stays, the old image is removed
#   not healthy -> the previous version is started again, and this commit is not tried again
#   not in the list any more -> the project is stopped and removed; volumes stay
# Run it by hand at any time:  bash ~/idp-vm/deploy.sh
set -uo pipefail

home="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

log() { printf '%s  %s\n' "$(date '+%F %T')" "$*"; }

# The token comes from the environment, so it never appears in the process list.
fetch() { # <folder> <address> <branch or commit>
  [ -d "$1" ] || git init -q --bare "$1" || return
  # shellcheck disable=SC2016
  git -C "$1" -c credential.helper= \
    -c credential.helper='!f() { echo "username=$GITHUB_USER"; echo "password=$GITHUB_TOKEN"; }; f' \
    fetch -q --depth 1 "$2" "$3"
}

compose() { # <folder with the files> <docker compose arguments>
  # The prefix keeps other Compose projects on this machine safe.
  docker compose -p "idp-$name" --env-file "$1/version.env" -f "$1/compose.yaml" "${@:2}"
}

# Docker refuses to remove an image that is still used.
remove_images() { compose "$1" config --images 2> /dev/null | xargs -r docker image rm > /dev/null 2>&1; }

field() { git -C "$home/registry" show "$list:projects/$name.yaml" | sed -n "s/^$1: *//p" | tr -d "\"'"; }

# Starts a version and waits until all of its containers are healthy.
start() { # <folder with the files>
  local states
  compose "$1" up -d --wait --wait-timeout "$WAIT" --remove-orphans > "$dir/output" 2>&1 || return
  # Docker Compose before 5.5.1 sometimes reports success when the waiting time is over. So we look ourselves.
  # shellcheck disable=SC2046
  states="$(docker inspect -f '{{.State.Health.Status}}' $(compose "$1" ps -aq) 2>&1)" &&
    ! grep -qvx healthy <<< "$states" && return
  echo "not healthy after $WAIT seconds: $states" >> "$dir/output"
  return 1
}

# Starts the current version if somebody stopped it. Changes nothing when it runs.
keep_running() {
  [ -d "$dir/current" ] || return 0
  compose "$dir/current" up -d --remove-orphans > "$dir/output" 2>&1 ||
    log "$name: cannot start: $(tail -n 1 "$dir/output")"
}

# Puts the approved files in "new". A problem here is often temporary, so the next run tries again.
prepare() {
  local commit="$1" short="${1:0:7}" file
  rm -rf "$dir/new" && mkdir -p "$dir/new" || return
  fetch "$dir/git" "$GIT_BASE/$name.git" "$commit" || { log "$name: cannot read $short from GitHub"; return 1; }
  for file in compose.yaml version.env; do
    git -C "$dir/git" show "$commit:deploy/vm/$file" > "$dir/new/$file" ||
      { log "$name: $short has no deploy/vm/$file"; return 1; }
  done
  echo "$commit" > "$dir/new/commit"
  compose "$dir/new" pull -q --policy missing || { log "$name: cannot download the image of $short"; return 1; }
}

deploy() {
  local commit="$1" short="${1:0:7}"
  if [ "$commit" = "$(cat "$dir/current/commit" 2> /dev/null)" ] ||
    [ "$commit" = "$(cat "$dir/failed" 2> /dev/null)" ] || ! prepare "$commit"; then
    keep_running
    return
  fi

  log "$name: starting $short"
  if start "$dir/new"; then
    rm -rf "$dir/old" "$dir/failed"
    [ ! -d "$dir/current" ] || mv "$dir/current" "$dir/old"
    mv "$dir/new" "$dir/current"
    log "$name: $short is running and healthy"
    [ ! -d "$dir/old" ] || remove_images "$dir/old"
    return
  fi

  log "$name: $short is not healthy, because:"
  tail -n 3 "$dir/output"
  compose "$dir/new" logs --no-color --tail 20
  echo "$commit" > "$dir/failed"
  if [ ! -d "$dir/current" ]; then
    compose "$dir/new" down > "$dir/output" 2>&1
    log "$name: stopped, because there is no older version"
  elif start "$dir/current"; then
    log "$name: went back to $(head -c 7 "$dir/current/commit")"
  else
    log "$name: the older version does not start either: $(tail -n 1 "$dir/output")"
  fi
  remove_images "$dir/new"
}

remove() {
  if [ -d "$dir/current" ] &&
    ! compose "$dir/current" down --remove-orphans --rmi all > "$dir/output" 2>&1; then
    log "$name: cannot stop it: $(tail -n 1 "$dir/output")"
    return
  fi
  rm -rf "$dir"
  log "$name: removed, because it is not in the list any more"
}

main() {
  # Written by install.sh: ORGANIZATION, GITHUB_USER, GITHUB_TOKEN. You may add VM_ADDRESS.
  # shellcheck source=/dev/null
  . "$home/config" || return
  GIT_BASE="${GIT_BASE:-https://github.com/$ORGANIZATION}"
  WAIT="${WAIT:-300}" # seconds; longer than start_period in compose.yaml
  export PATH="/usr/local/bin:/usr/bin:/bin:$PATH" DOCKER_CONFIG="$home/docker" GIT_TERMINAL_PROMPT=0
  export GITHUB_USER GITHUB_TOKEN VM_ADDRESS="${VM_ADDRESS:-127.0.0.1}"
  unset IDP_VERSION # it would win over version.env

  # Only one run at a time: a deployment can take longer than 2 minutes.
  exec 9> "$home/lock"
  flock -n 9 || { [ ! -t 1 ] || echo "another run is still busy"; return 0; }
  if [ "$(stat -c %s "$home/deploy.log" 2> /dev/null || echo 0)" -gt 1000000 ]; then
    tail -n 1000 "$home/deploy.log" > "$home/log.tmp" && cat "$home/log.tmp" > "$home/deploy.log"
  fi

  docker info > /dev/null 2>&1 || { log "Docker does not answer"; return 1; }
  # Without the list we change nothing. An empty list would remove every project.
  fetch "$home/registry" "$GIT_BASE/idp-projects.git" main ||
    { log "cannot read $GIT_BASE/idp-projects. Is the token still valid?"; return 1; }
  local names wanted=' ' commit
  list="$(git -C "$home/registry" rev-parse FETCH_HEAD)" || return
  names="$(git -C "$home/registry" ls-tree --name-only "$list" projects/)" || return

  for name in $(sed -nE 's|^projects/([a-z][a-z0-9-]*)\.yaml$|\1|p' <<< "$names"); do
    [ "$(field target)" = vm ] || continue
    wanted+="$name "
    dir="$home/projects/$name"
    mkdir -p "$dir"
    commit="$(field approvedCommit)"
    if [[ "$commit" =~ ^[0-9a-f]{40}$ ]]; then deploy "$commit"; else log "$name: approvedCommit is not valid"; fi
  done

  for dir in "$home"/projects/*/; do
    dir="${dir%/}"
    name="${dir##*/}"
    if [ -d "$dir" ] && [[ "$wanted" != *" $name "* ]]; then remove; fi
  done
}

# On one line: this file may be replaced while it runs.
main; exit
