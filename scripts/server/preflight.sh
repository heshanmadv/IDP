#!/usr/bin/env bash
# Phase 10 pre-flight. READ-ONLY: changes nothing. Run it ON THE SERVER:  bash preflight.sh
# Needs no sudo.

echo "== host =="
echo "hostname: $(hostname)"
id

echo
echo "== docker =="
if docker info >/dev/null 2>&1; then
  docker info 2>/dev/null | grep -E "Server Version|Storage Driver|Cgroup Version|Docker Root Dir|Rootless|Default Runtime"
else
  echo "docker NOT usable without sudo (is your user in the docker group?)"
fi
echo "running containers (names only): $(docker ps --format '{{.Names}}' 2>/dev/null | tr '\n' ' ')"
echo "existing kind clusters: $(kind get clusters 2>/dev/null | tr '\n' ' ' || true)"

echo
echo "== kernel limits =="
sysctl fs.inotify.max_user_instances fs.inotify.max_user_watches 2>/dev/null
echo "cgroup fs: $(stat -fc %T /sys/fs/cgroup 2>/dev/null)   (cgroup2fs = good)"

echo
echo "== outbound access (HTTP code) =="
for u in api.github.com github.com registry-1.docker.io ghcr.io registry.k8s.io quay.io dl.k8s.io releases.hashicorp.com get.helm.sh; do
  printf "%-24s" "$u"
  curl -s -o /dev/null -m 8 -w "%{http_code}\n" "https://$u/" || echo "FAILED"
done

echo
echo "== tools already installed =="
for t in kind kubectl helm terraform argocd git curl; do
  printf "%-10s" "$t"
  command -v "$t" || echo "-"
done

echo
echo "== ports in use (LISTEN) =="
ss -tln 2>/dev/null | grep -E ':(16443|18080|18081|18082|18083|7007|3000|8080|9090|80|443) ' || echo "none of 16443/18080-18083/7007/3000/8080/9090/80/443 (besides any listed above)"

echo
echo "== resources =="
free -h | head -2
nproc
echo "-- disk (your home) --"
df -h "$HOME" | tail -1
echo "-- what you already use in ~ --"
du -sh "$HOME" 2>/dev/null
