# Phase 11 - Terraform: cluster foundations as code

## Result
One `terraform apply` creates the platform namespaces (`argocd`, `monitoring`, `idp`), one namespace
with a quota per team, and installs Argo CD. Running it again changes nothing; `terraform destroy` removes it.

## Files (`infra/terraform/`)
| File | Purpose |
|---|---|
| `versions.tf` | providers (`kubernetes`, `helm`), pinned to context `kind-idp` |
| `variables.tf` | inputs, including the `teams` map |
| `terraform.tfvars` | which teams exist and their quotas (not secret, committed) |
| `namespaces.tf` | namespaces, `ResourceQuota`, `LimitRange` |
| `argocd.tf` | Argo CD Helm release, trimmed for a small cluster |
| `outputs.tf` | team namespaces, chart version, admin password command |
| `.gitignore` | keeps state files out of git |

## Why this shape
Teams are **data** (`terraform.tfvars`), not code. A new team is one entry. The same idea (describe what
you need, let the platform generate the rest) is the basis of the adaptive platform we are heading for.

## Where Terraform runs
On the server, next to the cluster. The state file therefore lives in `~/idp/terraform/` there. It is the
record of what Terraform created: do not delete it, and do not commit it. A company setup would use a
remote backend (S3, GCS, Terraform Cloud) with locking.

## Steps
1. **Laptop (Ubuntu):** copy the folder to the server.
   ```bash
   scp -r ~/projects/IDP/infra/terraform cse_g2@10.8.100.18:~/idp/
   ```
2. **Server:** check the cluster is healthy first (all pods `Running`).
   ```bash
   kubectl get pods -A
   ```
3. **Server:** download providers and check the code. Neither command changes the cluster.
   ```bash
   cd ~/idp/terraform && terraform init && terraform validate
   ```
4. **Server:** preview. Read-only.
   ```bash
   terraform plan
   ```
5. **Server:** apply (answer `yes`). Argo CD takes a few minutes to start.
   ```bash
   terraform apply
   ```
6. **Server:** verify.
   ```bash
   kubectl get ns
   kubectl get pods -n argocd
   kubectl describe quota -n team-orders
   ```
7. **Open the Argo CD UI** from the laptop. This one command opens the SSH tunnel and the port-forward together:
   ```bash
   ssh -L 18080:127.0.0.1:18080 cse_g2@10.8.100.18 '~/idp/bin/kubectl -n argocd port-forward svc/argocd-server 18080:443 --address 127.0.0.1'
   ```
   Browse to https://localhost:18080 (accept the self-signed certificate warning). User `admin`; get the
   password on the server with the command in `terraform output argocd_admin_password_command`.
   Do not paste the password into chats or commit it.
8. **Laptop:** bring the lock file back so provider versions are pinned in git.
   ```bash
   scp cse_g2@10.8.100.18:~/idp/terraform/.terraform.lock.hcl ~/projects/IDP/infra/terraform/
   ```

## Not in this phase
Managing the GitHub organization (repositories, teams) with Terraform needs a GitHub token on the server.
It is left out until there is a safe place for that secret.

## Remove
`terraform destroy` (in `~/idp/terraform`) removes what Terraform created; `bash ~/idp/kind-down.sh` removes the whole cluster.
