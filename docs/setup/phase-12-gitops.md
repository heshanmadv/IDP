# Phase 12 - GitOps: Argo CD deploys PostgreSQL and the portal

## Result
```
git push -> GitHub Actions builds the image -> GHCR -> tag committed to git -> Argo CD deploys
```
The portal runs in the cluster (namespace `idp`) with GitHub sign-in only.

## Files
| File | Purpose |
|---|---|
| `.github/workflows/portal-image.yaml` | build, push to GHCR, commit the new image tag |
| `deploy/k8s/postgres/` | PostgreSQL StatefulSet (5 GB volume) and service |
| `deploy/k8s/portal/` | portal Deployment, service, cluster config |
| `deploy/argocd/root.yaml` | the one file applied by hand |
| `deploy/argocd/apps/` | the applications Argo CD keeps in sync |
| `scripts/server/create-secrets.sh` | creates the secret `idp-secrets` (never in git) |
| `portal/.../signInModule.tsx` | Guest is shown only when `auth.environment` is `development` |

## Steps
Replace `<user>@<server>` with your server login. The repository is public, so keep real addresses out of it.

1. **Laptop:** commit and push everything.
2. **GitHub:** Actions tab -> "Portal image" must finish green (first run 10-15 minutes).
3. **GitHub:** your profile -> Packages -> `idp-portal` -> Package settings -> Change visibility -> **Public**.
4. **Laptop:** `git pull` (the workflow added a commit). Do this before every later push.
5. **GitHub:** create a **new** token for the server with the same scopes as in Phase 3, so it can be revoked on its own.
6. **Laptop:** `scp scripts/server/create-secrets.sh <user>@<server>:~/idp/`
7. **Server:** `bash ~/idp/create-secrets.sh` and type the three values (secrets stay hidden).
8. **Server:** start GitOps:
   ```bash
   kubectl apply -f https://raw.githubusercontent.com/heshanmadv/IDP/main/deploy/argocd/root.yaml
   ```
9. **Server:** watch until both pods are `1/1 Running` (Ctrl+C to stop watching):
   ```bash
   kubectl get pods -n idp -w
   ```
10. **Laptop:** stop the local portal (port 7007 must be free), then open the tunnel and keep it running:
    ```bash
    cd ~/projects/IDP && docker compose stop portal
    ssh -t -o ExitOnForwardFailure=yes -L 127.0.0.1:7007:127.0.0.1:7007 <user>@<server> '~/idp/bin/kubectl -n idp port-forward svc/portal 7007:7007 --address 127.0.0.1'
    ```
    `docker compose` only works inside the repo folder. `ExitOnForwardFailure` makes ssh stop with an
    error if port 7007 is still taken, instead of silently leaving you on the local portal.
    Browse to http://localhost:7007. The existing GitHub OAuth callback URL keeps working.

## Check
- Argo CD shows `idp-root`, `idp-postgres`, `idp-portal` as **Synced / Healthy**.
- The sign-in page offers GitHub only.
- Change something in `catalog/`, push: the portal picks it up without a new image.
- Change something in `portal/`, push: a new image is built and rolled out.

## Troubleshooting
| Symptom | Look at |
|---|---|
| `ImagePullBackOff` | workflow green? package public? `newTag` no longer `bootstrap`? |
| `CreateContainerConfigError` | `idp-secrets` missing: run step 7 |
| portal restarts | `kubectl logs -n idp deploy/portal --tail=50` (remove any secrets before sharing) |
| `OOMKilled` | `kubectl describe pod -n idp -l app=portal` |

## Known limits
- Everyone with Docker or sudo rights on the server can read cluster secrets. Use a token you can revoke.
- One replica, no backups, no TLS: fine for a lab, not for a company (see the adaptive/production plan).
