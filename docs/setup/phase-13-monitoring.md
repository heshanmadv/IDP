# Phase 13 - Monitoring: Prometheus, Alertmanager, Grafana

## Result
Argo CD installs `kube-prometheus-stack` into `monitoring`, plus our own alerts and an "IDP portal" dashboard.
The portal's catalog page links to Grafana and Argo CD.

## Files
| File | Purpose |
|---|---|
| `deploy/argocd/apps/monitoring.yaml` | the Helm chart, trimmed (3 days of data, small limits) |
| `deploy/argocd/apps/monitoring-extras.yaml` | applies `deploy/k8s/monitoring` |
| `deploy/k8s/monitoring/portal-alerts.yaml` | alerts: portal down, database down, restarts, memory |
| `deploy/k8s/monitoring/dashboards/idp-portal.json` | Grafana dashboard |
| `scripts/server/create-grafana-secret.sh` | random Grafana admin password, kept out of git |
| `scripts/tunnel.sh` | one command for Portal, Argo CD, Grafana, Prometheus |

## Steps
1. **Server:** give the cluster more room (monitoring needs about 1 GB):
   ```bash
   docker update --memory 6g --memory-swap 6g idp-control-plane
   ```
2. **Laptop:** `scp scripts/server/create-grafana-secret.sh <user>@<server>:~/idp/`
3. **Server:** `bash ~/idp/create-grafana-secret.sh` (do this **before** pushing).
4. **Laptop:** `git pull`, commit, push. Argo CD picks up the new applications within about 3 minutes.
5. **Server:** wait until everything is `Synced` / `Healthy` and the pods are `Running`:
   ```bash
   kubectl get applications -n argocd
   kubectl get pods -n monitoring
   ```
6. **Laptop:** `IDP_SERVER=<user>@<server> bash scripts/tunnel.sh`, then open
   Grafana http://localhost:18030 (user `admin`) -> Dashboards -> **IDP portal**.

## Test the alert
Argo CD would immediately undo a manual change, so pause automatic sync first (server):
```bash
kubectl -n argocd patch app idp-root --type merge -p '{"spec":{"syncPolicy":{"automated":null}}}'
kubectl -n argocd patch app idp-portal --type merge -p '{"spec":{"syncPolicy":{"automated":null}}}'
kubectl -n idp scale deploy/portal --replicas=0
```
After 2-3 minutes `PortalDown` shows as firing at http://localhost:18090/alerts. Restore:
```bash
kubectl apply -f https://raw.githubusercontent.com/heshanmadv/IDP/main/deploy/argocd/root.yaml
```
Argo CD turns sync back on and starts the portal again (restart the tunnel afterwards).

## Limits
- Alerts are visible in the UIs only; no email or Slack receiver yet.
- The portal exports no application metrics yet; the dashboard shows container and Kubernetes metrics.
- Node metrics describe the whole shared server, including other people's workloads.
