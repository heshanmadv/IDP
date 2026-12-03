# IDP — Master Plan (Backstage-based Internal Developer Platform)

> Status: **Planning** · Implementation goes phase by phase. Each phase ends with a
> working, committed result you can demo.

## 0. End goal (beyond the phases)

The phases build the **foundation**, not the finished product. The goal is an **adaptive** IDP a company
can use: golden paths that adapt to each project (same language, different architecture, deployment
target, service discovery or monitoring), onboarding of existing projects, and updates when standards
change. Reference to revisit: preprint
[doi 10.20944/preprints202608.0465.v1](https://doi.org/10.20944/preprints202608.0465.v1)
(adaptive IDPs with golden paths; not peer-reviewed). The adaptive design gets its own plan.

---

## 1. Verdict on the downloaded project (`IDP_Backstage-master`)

**It is a blueprint/skeleton, not a working application.** Keep it as idea-reference only.

| Check | Result |
|---|---|
| Total size | 65 files, ~1,900 lines (a real Backstage app is thousands of files + `node_modules`) |
| `package.json`, `yarn.lock` | ❌ Missing — nothing can be installed or started |
| `packages/app` (frontend) / `packages/backend` | ❌ Missing — there is no Backstage app at all |
| Custom plugins (`plugin-finops`, `plugin-approvals`) | ❌ Single `.tsx` files, no plugin package, no backend API behind `/api/finops`, `/api/approvals` |
| Scaffolder template | ⚠️ Uses `github:actions:workflow` (not a real built-in action); skeleton paths won't resolve |
| Helm chart for Backstage | ❌ `Chart.yaml` + `values.yaml` only, no `templates/`; image `backstage/backstage:latest` doesn't exist as a usable app image |
| Dockerfile | ❌ Missing (CI workflow builds an image that can't be built) |
| Terraform | ⚠️ Single resources, no state backend, no variables files — demo snippets |
| Guardrails / Custodian / PagerDuty / Slack bots | ⚠️ Example snippets, not wired into anything |

**Decision:** build fresh in this folder using the official generator
`npx @backstage/create-app@latest` (always correct and up to date), then add our
own catalog, templates, plugins, and deployment step by step. Good ideas from the
download (golden-path templates, FinOps, approvals, guardrails, observability) are
kept for the later phases.

---

## 2. Requirements

### 2.1 Development environment: **WSL2 (Ubuntu)** — decided

All development happens **inside WSL2 Ubuntu**, not on native Windows. Reasons:
Backstage's native npm modules (e.g. `isolated-vm`) compile out of the box on
Linux, file watching/hot-reload is reliable, and production runs on Linux anyway.

**Where the code lives:** `~/projects/IDP` inside Ubuntu
(`/home/vimukthaheshan/projects/IDP`), cloned from `github.com/heshanmadv/IDP`.
Do **not** develop under `/mnt/c/...` (the Windows Desktop folder) — it is
5–10× slower for `yarn install` and file watchers often miss changes.
From Windows you can still open it in Explorer at
`\\wsl.localhost\Ubuntu\home\vimukthaheshan\projects\IDP`, and in VS Code via the **WSL** extension (`code .` from Ubuntu).
After moving, the Windows folder `Desktop\IDP\IDP` is no longer used — edit only the WSL copy.

| Tool (inside Ubuntu unless noted) | Needed | Current state | Action |
|---|---|---|---|
| WSL2 + Ubuntu | WSL 2 | ✅ Ubuntu 22.04.5, WSL 2 | — |
| `.wslconfig` (Windows) | memory limit + swap | ❌ none (WSL gets ~50% of 7.6 GB RAM) | Set `memory=5GB`, `swap=8GB` (Phase 0) |
| **Node.js** | **24 LTS (24.15+)** via `nvm` — create-app 0.9.4 rejects Node 22 | ✅ fixed in Phase 0 (was: Windows npm leaking in via PATH) | Install nvm → Node 24 |
| Yarn | 4.x via Corepack | ❌ (Windows yarn 1.x visible — must not be used) | `corepack enable` |
| build-essential, Python 3 | gcc/g++/make, python3 | ✅ gcc 11.4, make 4.3, Python 3.10 | `apt install build-essential` to be sure |
| Git | 2.x | ✅ 2.34 | set name/email, `core.autocrlf input`, Windows credential manager |
| Docker | Docker Desktop **WSL integration** for Ubuntu | ⚠️ Docker Desktop installed, integration not active | Enable in Docker Desktop → Settings → Resources → WSL Integration |
| inotify watchers | ≥ 524288 | default | raise limit (Phase 0) |
| kubectl, Helm, kind, Terraform, ArgoCD CLI | — | installed on the **shared server** in `~/idp/bin` (not on the laptop) | Phase 10 |
| VS Code + **WSL extension** (Windows) | — | VS Code installed | Install the "WSL" extension |

Hardware: this PC has **~7.6 GB RAM** — workable but tight. Close heavy apps
while running `yarn start`; the 8 GB swap in `.wslconfig` prevents crashes.
~10 GB free disk needed.

Step-by-step commands: **[setup/phase-0-wsl2.md](setup/phase-0-wsl2.md)**.

### 2.2 Accounts / external services

| Service | Needed? | Why | Cost |
|---|---|---|---|
| **GitHub account + a GitHub organization** | ✅ Required from Phase 3 | Sign-in, reading `catalog-info.yaml` from repos, creating new repos from templates, GitHub Actions | Free |
| GitHub **Personal Access Token** (dev) → later a **GitHub App** (prod) | ✅ | Backstage integration auth | Free |
| GitHub **OAuth App** | ✅ | "Sign in with GitHub" | Free |
| GitHub Container Registry (GHCR) | Phase 9+ | Store the portal Docker image | Free for public, generous for private |
| Cloud provider (AWS / Azure / GCP) | ❌ Not needed until Phase 12 | Hosting for the team | See §6 |
| Slack / PagerDuty / Jira | Optional (Phase 13) | Notifications, on-call, approvals | Free tiers exist |

### 2.3 Knowledge you'll use

TypeScript + React (frontend plugins), Node.js/Express (backend plugins), YAML
(catalog/templates/config), Docker, basic Kubernetes + Helm, GitHub Actions.
We'll learn each where it appears.

---

## 3. Target folder structure

```
IDP/                                   ← this git repository
├── README.md                          project overview + quick start
├── .gitignore
├── .env.example                       list of required env vars (no secrets!)
├── docker-compose.yml                 local PostgreSQL (Phase 2) → full stack (Phase 9)
│
├── docs/                              platform documentation (also shown in TechDocs)
│   ├── PLAN.md                        ← this file
│   ├── architecture.md                diagrams + component overview
│   ├── adr/                           Architecture Decision Records (0001-use-backstage.md, …)
│   ├── setup/                         local-setup.md, github-setup.md, deploy.md
│   └── runbooks/                      how to operate / troubleshoot the portal
│
├── portal/                            ← THE BACKSTAGE APP (generated by create-app)
│   ├── package.json                   Yarn workspaces root
│   ├── .yarnrc.yml / yarn.lock
│   ├── app-config.yaml                base config (no secrets)
│   ├── app-config.local.yaml          your local overrides  (git-ignored)
│   ├── app-config.production.yaml     production overrides (Postgres, URLs)
│   ├── catalog-info.yaml              the portal registers itself
│   ├── packages/
│   │   ├── app/                       frontend (React) – routes, sidebar, entity pages, home page
│   │   └── backend/                   backend (Node) – plugin list, Dockerfile
│   └── plugins/                       OUR custom plugins (created with `yarn new`)
│       ├── finops/                    frontend: cost dashboard per team/service      (Phase 11)
│       ├── finops-backend/            backend: cost API                               (Phase 11)
│       ├── approvals/                 frontend: approve infra requests                (Phase 11)
│       ├── approvals-backend/         backend: approvals API + DB                     (Phase 11)
│       ├── scaffolder-backend-module-idp/   custom template actions                   (Phase 5/11)
│       └── permission-policy/         RBAC rules (who can do what)                    (Phase 7)
│
├── catalog/                           Software Catalog data (Backstage entity YAML)
│   ├── all.yaml                       Location entity that points to everything below
│   ├── org/                           groups.yaml (teams), users.yaml
│   ├── domains/                       e.g. commerce.yaml, platform.yaml
│   ├── systems/                       e.g. online-shop.yaml, idp.yaml
│   ├── components/                    services/websites/libraries not yet in own repos
│   ├── apis/                          OpenAPI / AsyncAPI / GraphQL definitions
│   └── resources/                     databases, buckets, queues
│
├── templates/                         Software Templates (golden paths)
│   ├── all.yaml                       Location for all templates
│   ├── nodejs-service/                template.yaml + skeleton/ (code, Dockerfile, CI, docs, catalog-info)
│   ├── python-fastapi-service/
│   ├── go-service/
│   ├── react-frontend/
│   ├── docs-site/                     documentation-only repo
│   ├── terraform-s3-bucket/           infra request → PR to infra repo
│   └── register-existing-repo/        import an existing GitHub repo into the catalog
│
├── deploy/                            how the PORTAL itself is deployed
│   ├── helm/values-dev.yaml           values for the official Backstage Helm chart
│   ├── helm/values-prod.yaml
│   ├── k8s/                           extra manifests (namespace, secrets template, ingress)
│   └── argocd/                        ArgoCD Application for GitOps deploy (optional)
│
├── infra/                             cloud infrastructure as code (Phase 12)
│   └── terraform/
│       ├── modules/                   network/, kubernetes/, postgres/, storage/
│       └── envs/                      dev/, prod/   (backend.tf, main.tf, variables.tf, terraform.tfvars.example)
│
├── platform/                          add-ons that run in the cluster (Phase 13)
│   ├── observability/                 Prometheus/Grafana values, dashboards, SLO rules
│   └── policies/                      Kyverno/OPA policies (guardrails)
│
├── scripts/                           helper scripts (bootstrap.ps1, seed-catalog.ps1)
│
└── .github/
    └── workflows/
        ├── portal-ci.yaml             lint, type-check, test on every PR
        └── portal-release.yaml        build Docker image → push GHCR → deploy
```

**Why `portal/` as a sub-folder?** The Backstage app is itself a monorepo with
its own tooling. Keeping it in `portal/` leaves room for catalog data, templates,
infrastructure, and docs next to it without mixing them into the app's workspace.

**How catalog/templates are loaded:**
- Local dev → `type: file` locations (e.g. `../../../catalog/all.yaml`, relative to `portal/packages/backend`).
- Production → `type: url` locations pointing at this repo on GitHub, so changes are picked up without rebuilding the image.

---

## 4. Phased implementation plan

Each phase = one or more git commits. Don't start a phase before the previous
one's **"Done when"** is true.

### Phase 0 — Prepare WSL2, tools & accounts
Full commands: [setup/phase-0-wsl2.md](setup/phase-0-wsl2.md)
- `.wslconfig` (memory 5 GB, swap 8 GB) → `wsl --shutdown`.
- Ubuntu: `build-essential`, raise inotify limit, stop Windows `node`/`npm`/`yarn` from leaking in.
- `nvm` → Node 24 LTS → `corepack enable`.
- Git config + Windows Git Credential Manager; push this repo, clone it to `~/projects/IDP`.
- Docker Desktop WSL integration for Ubuntu; VS Code WSL extension.
- Create GitHub organization (e.g. `heshanmadv-idp`), Personal Access Token (scopes: `repo`, `workflow`, `read:org`, `read:user`, `user:email`).
- **Done when (inside Ubuntu):** `which node` → `~/.nvm/...`, `node -v` → v24.15+,
  `yarn -v` → 4.x (inside the repo after Phase 1) / Corepack enabled, `docker run hello-world` works,
  `~/projects/IDP` is a git clone, PAT saved securely.

### Phase 1 — Generate & run Backstage locally
- In Ubuntu: `cd ~/projects/IDP && npx @backstage/create-app@latest` → app name `portal`.
- `cd portal && yarn start` → frontend http://localhost:3000, backend http://localhost:7007.
- Set app title / org name in `app-config.yaml`; add root `.gitignore`, `README.md`.
- **Done when:** portal opens in the browser with Guest sign-in, example entities visible, committed.

### Phase 2 — PostgreSQL & configuration hygiene
- `docker-compose.yml` with PostgreSQL 16; switch `backend.database` from SQLite to Postgres.
- Split config: `app-config.yaml` (shared) / `app-config.local.yaml` (git-ignored) / `app-config.production.yaml`.
- Secrets only via environment variables (`${POSTGRES_PASSWORD}`, `${GITHUB_TOKEN}`) + `.env.example`.
- **Done when:** data survives a backend restart; no secret is in git.

### Phase 3 — GitHub integration & real sign-in
- `integrations.github` with the PAT.
- GitHub OAuth App → "Sign in with GitHub"; sign-in resolver matches GitHub user → catalog `User`.
- Org data: start with `catalog/org/*.yaml`; optionally the GitHub org provider to import teams/members automatically.
- **Done when:** you sign in with GitHub and your profile page shows your team.

### Phase 4 — Software Catalog: model your organization
- Create `catalog/` tree: domains → systems → components / APIs / resources, owned by groups.
- Register the portal itself, plus 2–3 sample services (can be small demo repos in your GitHub org).
- Enable GitHub discovery so any repo with `catalog-info.yaml` is imported automatically.
- **Done when:** the catalog graph shows owner → system → components → APIs relationships.

### Phase 5 — Software Templates (golden paths)
- `templates/nodejs-service`: form → `fetch:template` → `publish:github` → `catalog:register`.
  Skeleton contains: app code, `Dockerfile`, `.github/workflows/ci.yaml`, `catalog-info.yaml`, `mkdocs.yml` + `docs/`.
- Then `python-fastapi-service`, `go-service`, `react-frontend`, `register-existing-repo`.
- **Done when:** clicking "Create" produces a new GitHub repo whose CI runs green and which appears in the catalog with docs.

### Phase 6 — TechDocs (docs-as-code)
- Enable TechDocs (local builder + local publisher for dev; Docker or `mkdocs` installed).
- `docs/` of this repo + every templated service rendered in the portal.
- **Done when:** the "Docs" tab works for the portal and for a templated service.

### Phase 7 — Search, Home page, Permissions
- Search with the Postgres engine (catalog + TechDocs collators).
- Custom Home page: quick links, starred entities, "Create something" shortcut, team's services.
- Permission framework: custom policy (e.g. only `platform-team` can run infra templates; only owners can unregister entities).
- **Done when:** search finds docs and services; a non-platform user is blocked from infra templates.

### Phase 8 — Integrate the dev tool-chain into entity pages
- GitHub Actions plugin (CI runs per component).
- Kubernetes plugin (pods/deployments per service) — uses local cluster from Phase 10, so can be revisited.
- Optional: ArgoCD, Grafana links, SonarQube, PagerDuty, Tech Radar, Tech Insights/Scorecards.
- **Done when:** a service page shows its CI runs, docs, API, owner, and links in one place.

### Phase 9 — Containerize the portal
- `yarn tsc && yarn build:backend` → build image with the generated `packages/backend/Dockerfile`.
- `docker-compose.yml` runs portal + Postgres together in production mode.
- **Done when:** `docker compose up` gives a working portal at http://localhost:7007 without `yarn start`.

> **Revised plan for Phases 10–15 (replaces the earlier "local Kubernetes / cloud" phases).**
> The platform now runs on the shared university server (`cse_g2@10.8.100.18`, 31 GB RAM,
> max 50 GB disk for us) instead of the 7.6 GB laptop. It uses **kind** (Kubernetes inside Docker, easy to
> delete, no host-level changes, so other students' projects are not affected) with everything under `~/idp`,
> RAM/CPU capped on the cluster container, and access through an SSH tunnel. No public cloud is needed.
> GitOps flow: `push -> GitHub Actions -> GHCR image -> ArgoCD -> cluster -> Prometheus/Grafana -> Backstage`.

### Phase 10 — Kubernetes cluster on the server (kind)
Guide: [setup/phase-10-cluster.md](setup/phase-10-cluster.md)
- Pre-flight check, then `kind`, `kubectl`, `helm`, `terraform`, `argocd` installed into `~/idp/bin` (no sudo).
- Cluster `idp` from `infra/kind/kind-config.yaml` (API on server loopback only), capped at 4 GB RAM / 3 CPUs (server had ~5 GB free RAM at pre-flight; lean stack, raise later if allowed).
- Access from the laptop through an SSH tunnel.
- **Done when:** `kubectl get nodes` shows `idp-control-plane` Ready from the server and from the laptop.

### Phase 11 — Terraform: foundations as code
- `infra/terraform`: namespaces (`argocd`, `monitoring`, `idp`, team namespaces), resource quotas, and the ArgoCD Helm release (providers: kubernetes, helm; optional github for repos/teams of the org).
- State kept locally on the server (git-ignored), documented trade-off.
- **Done when:** `terraform apply` creates the namespaces + ArgoCD; `terraform destroy` removes them cleanly.

### Phase 12 — ArgoCD GitOps: deploy PostgreSQL and the portal from Git
- GitHub Actions builds the portal image and pushes it to GHCR; ArgoCD app-of-apps in `deploy/argocd/` deploys PostgreSQL and the portal (`deploy/k8s` or Helm values) from this repo.
- Guest sign-in removed; secrets created in the cluster (not in git); catalog loaded from GitHub URLs.
- **Done when:** a push to `main` updates the running portal automatically; portal reachable by SSH tunnel with GitHub login.

### Phase 13 — Monitoring: Prometheus, Alertmanager, Grafana
- `kube-prometheus-stack` deployed by ArgoCD with limited retention (a few days) and storage caps.
- Dashboards for cluster + portal, a few alert rules; Grafana/ArgoCD links added to catalog entities.
- **Done when:** Grafana shows the portal's CPU/memory and an alert fires when the portal pod is down.

### Phase 14 — Golden path to Kubernetes
- Node.js template also generates Kubernetes manifests + an ArgoCD Application, so a new service is deployed automatically.
- Backstage **Kubernetes plugin** (pods per service), ArgoCD and Grafana links on entity pages.
- Template "request a team namespace" (PR to the Terraform/GitOps repo).
- **Done when:** *Create -> Node.js Service* ends with a running service visible in ArgoCD, Grafana and the Kubernetes tab.

### Phase 15 — Platform extras
- Policies (Kyverno), scorecards, notifications, FinOps/approvals plugin ideas below, Tech Radar.
- Optional upgrade path: k3s instead of kind if the server owner allows a permanent cluster.

### Custom plugins (ideas, can be done any time after Phase 12)
- Learn plugin development with `yarn new` (frontend plugin, backend plugin, scaffolder module).
- **Approvals**: infra template requests stored in DB → approver page → approve/reject → continues (custom scaffolder action / GitHub PR merge).
- **FinOps**: cost per team/service (start with mock data → Infracost / cloud billing API).
- Custom scaffolder actions (e.g. `idp:notify`, `idp:create-namespace`).
- **Done when:** each plugin works end-to-end with backend API, tests, and appears on entity/home pages.

### Phase 12 — Cloud production deployment (optional for learning, needed for a team)
- Terraform in `infra/terraform`: network, managed Kubernetes *or* a VM, managed PostgreSQL, object storage for TechDocs.
- GitHub App instead of PAT; HTTPS domain + TLS (cert-manager / Let's Encrypt).
- CI/CD: `portal-ci.yaml` (lint/test on PR) and `portal-release.yaml` (build → GHCR → deploy via Helm or ArgoCD).
- **Done when:** team members reach `https://idp.<your-domain>` and sign in with GitHub.

### Phase 13 — Platform extras (stretch goals from the downloaded blueprint)
- Observability (Prometheus/Grafana) for portal + templated services; golden-signal dashboards.
- Guardrails: Kyverno/OPA policies, Infracost in infra PRs, resource quotas per team namespace.
- Incident automation: PagerDuty plugin, Slack notifications.
- Scorecards: "every service has an owner, docs, passing CI".

---

## 5. Local architecture (Phases 1–9)

```
 Browser ──► Backstage frontend (React, :3000 in dev)
                  │  REST
                  ▼
           Backstage backend (Node, :7007)
           ├─ catalog      ──► reads YAML from ./catalog and GitHub repos
           ├─ scaffolder   ──► creates GitHub repos from ./templates
           ├─ techdocs     ──► builds MkDocs → serves docs
           ├─ search       ──► indexes catalog + docs
           ├─ auth         ──► GitHub OAuth
           ├─ permission   ──► RBAC policy
           └─ custom plugins (finops, approvals)
                  │
                  ▼
           PostgreSQL (Docker)
```

---

## 6. Cloud requirements

**Phases 0–11 need NO cloud** — everything runs on your PC (Docker + local
Kubernetes). Only GitHub (free) is required.

Cloud is needed only when other people must use the portal (Phase 12):

| Need | AWS | Azure | GCP | Cheap alternative |
|---|---|---|---|---|
| Run the portal container | EKS (or ECS / EC2) | AKS (or Container Apps / VM) | GKE (or Cloud Run / VM) | One small VM with Docker Compose |
| PostgreSQL | RDS for PostgreSQL | Azure Database for PostgreSQL | Cloud SQL | Postgres container on the same VM |
| TechDocs storage | S3 | Blob Storage | Cloud Storage | Local disk on VM |
| Container registry | ECR | ACR | Artifact Registry | GHCR (free) |
| Secrets | Secrets Manager | Key Vault | Secret Manager | `.env` on VM (protected) |
| DNS + HTTPS | Route 53 + ACM | Azure DNS + cert | Cloud DNS + cert | Any domain + Let's Encrypt (Caddy/nginx) |

**Rough monthly cost (verify current pricing — it changes):**
- *Learning / demo*: single small VM (2 vCPU, 4 GB RAM) + Docker Compose ≈ **US$10–30/month**, or free credits (AWS Free Tier, Azure for Students, GCP free trial).
- *Team production*: managed Kubernetes + managed Postgres + storage + load balancer ≈ **US$150–400+/month**.

Recommendation: build everything locally first; pick a cloud only at Phase 12 —
choose the one your company/university already uses.

---

## 7. What the finished IDP can do — with examples

| # | Capability | Example |
|---|---|---|
| 1 | **Software Catalog** — single inventory of all services, websites, libraries, APIs, databases | "Who owns `payment-service`, what system is it part of, which APIs does it consume?" → open its page: owner `team-payments`, system `online-shop`, consumes `orders-api`. |
| 2 | **Self-service project creation (golden paths)** | New dev clicks *Create → Node.js Service*, enters `order-service`, owner `team-orders` → 1 minute later a GitHub repo exists with code, Dockerfile, CI pipeline, docs, and it's registered in the catalog. |
| 3 | **Self-service infrastructure requests** | *Create → S3 Bucket* with name + environment → portal opens a Terraform PR in the infra repo; after approval & merge, CI applies it. |
| 4 | **Approvals / guardrails** | A request for a large database waits on the *Approvals* page until a platform engineer approves; small requests auto-approve. |
| 5 | **TechDocs (docs-as-code)** | Markdown in each repo's `docs/` appears as the service's *Docs* tab; searchable; always next to the code. |
| 6 | **API catalog** | `orders-api` OpenAPI spec rendered with try-it docs; see every service that provides/consumes it before you change it. |
| 7 | **CI/CD visibility** | Service page shows latest GitHub Actions runs; re-run a failed build without leaving the portal. |
| 8 | **Kubernetes visibility** | See pods, restarts, and errors of `order-service` in dev/prod clusters from its page. |
| 9 | **Unified search** | Search "refund" → finds the `refund-service`, its API, and the runbook page in docs. |
| 10 | **Team pages & ownership** | `team-payments` page lists all their services, APIs, docs, and members — useful for on-call and reorganizations. |
| 11 | **Onboarding** | New hire's home page: "Start here" docs, team links, templates — productive on day one instead of week three. |
| 12 | **Permissions (RBAC)** | Only the platform team can run production-infra templates; only owners can unregister their components. |
| 13 | **FinOps / cost visibility** (custom plugin) | Team page shows "Cloud cost this month: $412, +8% vs last month", broken down by service. |
| 14 | **Scorecards / standards** | Every service is graded: has owner ✅, has docs ✅, CI passing ❌ → drives quality across teams. |
| 15 | **Tech Radar** | Shows which technologies are *Adopt / Trial / Assess / Hold* (e.g. Adopt: PostgreSQL; Hold: Angular 1). |
| 16 | **Incident & on-call** | Service page shows who's on call (PagerDuty) and lets you trigger an incident; Slack notification sent. |
| 17 | **Observability links** | One click from a service to its Grafana dashboard and SLO status. |
| 18 | **Notifications** | "Your template run finished", "Your approval request was approved". |

---

## 8. Next step

Start **Phase 0** in WSL2 Ubuntu — follow [setup/phase-0-wsl2.md](setup/phase-0-wsl2.md).
Then Phase 1 generates the real Backstage app in `~/projects/IDP/portal/`.
