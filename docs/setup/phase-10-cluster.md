# Phase 10 - Kubernetes cluster on the shared server (kind)

## Result
A single-node Kubernetes cluster named `idp` running on the university server, isolated inside Docker,
capped at 4 GB RAM / 3 CPUs by default (the server had only ~5 GB free RAM at pre-flight; raise later if usage allows), reachable only through an SSH tunnel. Phases 11-14 (Terraform, ArgoCD,
Prometheus/Grafana, Kubernetes deployments) build on it.

## Why kind (and not k3s)
| | kind | k3s |
|---|---|---|
| Runs as | Docker containers (removable) | permanent systemd service on the host |
| Host changes | none | firewall/iptables rules, ports 6443/80/443 |
| Remove | `kind delete cluster --name idp` | uninstall script |
| Impact on other users | very low | higher |

kind was chosen because the server is shared. Real Kubernetes API, so everything learned here applies to k3s/EKS/AKS/GKE.

## Files
| File | Purpose |
|---|---|
| `scripts/server/preflight.sh` | read-only checks (docker, limits, internet, ports, disk) |
| `scripts/server/install-tools.sh` | installs `kind kubectl helm terraform argocd` into `~/idp/bin`, no sudo |
| `infra/kind/kind-config.yaml` | cluster `idp`, API server on `127.0.0.1:16443` |
| `scripts/server/kind-up.sh` | creates the cluster and applies the RAM/CPU cap |
| `scripts/server/kind-down.sh` | deletes only the `idp` cluster |

## Steps (all on your laptop unless "on server")
1. **Copy the files to the server** (private repo, so no git needed there). From Ubuntu on the laptop:
   ```bash
   cd ~/projects/IDP
   ssh cse_g2@10.8.100.18 'mkdir -p ~/idp'
   scp scripts/server/*.sh infra/kind/kind-config.yaml cse_g2@10.8.100.18:~/idp/
   ```
2. **Pre-flight (on server):** `ssh cse_g2@10.8.100.18`, then `bash ~/idp/preflight.sh`. Paste the output to me.
3. **Install tools (on server):** `bash ~/idp/install-tools.sh && source ~/.bashrc`
4. **Create the cluster (on server):** `bash ~/idp/kind-up.sh` (first run pulls ~1 GB of images, 2-5 minutes).
5. **Check (on server):** `kubectl get nodes` -> `idp-control-plane   Ready`; `kubectl get pods -A` -> all Running.
6. **Reach it from the laptop** (needed from Phase 12, optional now). Keep this running in its own terminal:
   ```bash
   ssh -N -L 16443:127.0.0.1:16443 cse_g2@10.8.100.18
   ```
   then copy the kubeconfig:
   ```bash
   mkdir -p ~/.kube
   ssh cse_g2@10.8.100.18 '~/idp/bin/kind get kubeconfig --name idp' > ~/.kube/idp-server.yaml
   KUBECONFIG=~/.kube/idp-server.yaml kubectl get nodes
   ```
   The kubeconfig points to `127.0.0.1:16443`, which the tunnel forwards. The certificate is valid for `127.0.0.1`, so no TLS tweaks are needed.

## Good manners on the shared server
- Everything lives in `~/idp`; the cluster is named `idp`.
- Never run `docker system prune` / `docker rm -f $(docker ps -aq)`: Docker is shared with other projects.
- The cluster binds to `127.0.0.1` only; nothing is exposed to the network.
- Watch usage: `docker stats --no-stream idp-control-plane` and `du -sh ~/idp`.
- To remove everything: `bash ~/idp/kind-down.sh`.

## Notes
- **Ingress is skipped for now.** The community `ingress-nginx` controller was announced for retirement in March 2026, so we reach services with `kubectl port-forward` through the SSH tunnel and decide on an ingress/Gateway later.
- Port 9090 is used by the server's web console, so Prometheus will not use it locally (Phase 13 uses 18090 style ports).
- The capped container can be resized: `MEM=6g CPUS=3 bash ~/idp/kind-up.sh` (re-run is safe, an existing cluster is only re-capped).
- Server Docker needs your user in the `docker` group; `preflight.sh` shows whether it is.

## Verify yourself
1. `kubectl get nodes` (server) -> Ready.
2. `docker ps --format '{{.Names}}'` shows `idp-control-plane` next to the other users' containers (do not touch those).
3. With the tunnel open, `KUBECONFIG=~/.kube/idp-server.yaml kubectl get ns` works on the laptop.
