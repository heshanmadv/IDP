# IDP — Master Plan (Backstage-based Internal Developer Platform)

> Status: **Phases 0–13 are built. Next: Phase 14, adaptive golden paths.** Each phase ends with a
> working, committed result you can demo.

## 0. End goal (beyond the phases)

The phases build the **foundation**, not the finished product. The goal is an **adaptive** IDP a company
can use: golden paths that adapt to each project (same language, different architecture, deployment
target, service discovery or monitoring), onboarding of existing projects, and updates when standards
change. Reference to revisit: preprint
[doi 10.20944/preprints202608.0465.v1](https://doi.org/10.20944/preprints202608.0465.v1)
(adaptive IDPs with golden paths; not peer-reviewed).
The design is in [design/adaptive-idp.md](design/adaptive-idp.md).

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
own catalog, templates, plugins, and deployment step by step. From the download we keep
the ideas of golden paths, guardrails and observability. FinOps and approvals are not planned.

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
| Cloud provider (AWS / Azure / GCP) | ❌ Not needed for Phases 0–14 | Hosting for a company | See §6 |
| JFrog | Optional (Phase 14, A2) | Real test of the JFrog registry option | 14-day trial of JFrog Cloud, check before use |

### 2.3 Knowledge you'll use

TypeScript + React (frontend plugins), Node.js/Express (backend plugins), YAML
(catalog/templates/config), Docker, basic Kubernetes + Helm, GitHub Actions.
We'll learn each where it appears.

---

## 3. Folder structure

`NEW` marks folders that Phase 14 adds; everything else exists.

```
IDP/
├── .env.example                 required environment variables (no secrets)
├── docker-compose.yml           local PostgreSQL, and the portal as a container
├── mkdocs.yml, catalog-info.yaml   this documentation as a catalog entry
├── docs/                        plan, design and setup guides (shown in TechDocs)
├── portal/                      the Backstage app
│   ├── app-config*.yaml         configuration
│   ├── packages/app/            frontend: theme, sidebar, home, sign-in, catalog
│   ├── packages/backend/        backend: plugin list, permission policy, Dockerfile
│   ├── packages/golden-path-engine/   NEW  matching, rendering, command line
│   └── plugins/                 NEW  golden path API, form fields, template actions
├── platform/                    NEW  schema, golden paths, modules, standards, examples
├── catalog/                     teams, users, domains, systems, components, APIs, resources
├── templates/                   the forms New project, Change project, Add existing project and Update projects
├── deploy/
│   ├── argocd/                  root.yaml and one file per application
│   └── k8s/                     portal, postgres, monitoring
├── infra/
│   ├── kind/                    cluster definition
│   └── terraform/               namespaces, team limits, Argo CD
├── scripts/                     dev, build, tunnel; server/ for the server scripts
└── .github/workflows/           portal image build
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
- Replaced in Phase 14 by the form *New project*. The first version was `templates/nodejs-service`: form → `fetch:template` → `publish:github` → `catalog:register`.
  Skeleton contains: app code, `Dockerfile`, `.github/workflows/ci.yaml`, `catalog-info.yaml`, `mkdocs.yml` + `docs/`.
- More languages come as modules in Phase 14, not as separate templates.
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
- Kubernetes plugin (pods/deployments per service) — installed; connected to the cluster in Phase 14 (A3).
- Optional: links to ArgoCD and Grafana.
- **Done when:** a service page shows its CI runs, docs, API, owner, and links in one place.

### Phase 9 — Containerize the portal
- `yarn tsc && yarn build:backend` → build image with the generated `packages/backend/Dockerfile`.
- `docker-compose.yml` runs portal + Postgres together in production mode.
- **Done when:** `docker compose up` gives a working portal at http://localhost:7007 without `yarn start`.

> **Phases 10–14 run on a shared university server** (31 GB RAM, max 50 GB disk for us)
> instead of the 7.6 GB laptop. It uses **kind** (Kubernetes inside Docker, easy to
> delete, no host-level changes, so other students' projects are not affected) with everything under `~/idp`,
> RAM/CPU capped on the cluster container, and access through an SSH tunnel. No public cloud is needed.
> GitOps flow: `push -> GitHub Actions -> GHCR image -> ArgoCD -> cluster -> Prometheus/Grafana -> Backstage`.

### Phase 10 — Kubernetes cluster on the server (kind)
Guide: [setup/phase-10-cluster.md](setup/phase-10-cluster.md)
- Pre-flight check, then `kind`, `kubectl`, `helm`, `terraform`, `argocd` installed into `~/idp/bin` (no sudo).
- Cluster `idp` from `infra/kind/kind-config.yaml` (API on server loopback only), capped at 6 GB RAM / 3 CPUs (change with `MEM` and `CPUS` in `scripts/server/kind-up.sh`).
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

### Phase 14 — Adaptive golden paths (the main goal)
Design: [design/adaptive-idp.md](design/adaptive-idp.md). A developer gives requirements, the platform recommends
a golden path, the developer changes the options, and the platform creates the project.

| Step | Work | Done when |
|---|---|---|
| Prepare ✅ | Remove unused plugins and example data, run tests in CI, pin GitHub Actions to exact commits | The portal works as before |
| A1 ✅ | Engine and first golden path (Java microservices on Kubernetes) | One command creates a project that runs on the cluster |
| A2 ✅ (JFrog built, not tested with a real account) | Matching, options, second golden path (Java monolith on a VM) | Three teams get three different projects from two golden paths |
| A3 ✅ | Create and change projects from the portal, see the steps below | A developer sees the golden path before creating, gets a running service, and changes it through a pull request |
| A4 ✅ | Existing projects | A pull request is open on a real older project |
| A5 ✅ | Safe updates | One rule change reaches every affected project, and edited files are kept |
| A6 (step 1 ✅) | Alert messages, logs, VM monitoring, policies, traces | One alert leads to the dashboard and logs of that service |

**Steps of A3**, one at a time ([details](design/adaptive-idp.md#11-a3-use-it-from-the-portal)):

| Step | Work |
|---|---|
| 1 ✅ | Form *New project* creates the repository |
| 2 ✅ | The form shows the golden path, the reasons, the contents and the files **before** it creates anything |
| 3 ✅ | Automatic approval: a green build is deployed without a command |
| 4 ✅ | Kubernetes tab: the service page shows its pods |
| 5 ✅ | Form *Change project* opens a pull request, for example to add Consul or a service |
| 6 ✅ | Node.js as a golden path; the old Node.js template is removed |

### Not planned
AI features, FinOps, approvals, Tech Radar, scorecards, PagerDuty and Slack bots. They don't make the platform
adaptive. They can be reconsidered after A6.

### Later — company use
- Managed Kubernetes with several nodes, managed PostgreSQL with backups, object storage for TechDocs.
- HTTPS address, company sign-in, GitHub App instead of a personal token, a secret vault.
- Remote Terraform state; development, test and production environments.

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
           └─ permission   ──► our access policy
                  │
                  ▼
           PostgreSQL (Docker)
```

---

## 6. Cloud requirements

**Phases 0–14 need no public cloud.** Development runs on the laptop and the cluster runs on the
shared server. Only GitHub (free) is required.

A company would choose from these when many people depend on the portal:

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

Recommendation: choose the cloud the company or university already uses.

---

## 7. What the finished IDP can do — with examples

| # | Capability | Example | State |
|---|---|---|---|
| 1 | **Software catalog** | "Who owns Orders Service, and what depends on it?" → open its page | Built |
| 2 | **Create a project** | *Create → New project* → Java or Node.js code, build, deployment, monitoring and docs, listed in the catalog | Built |
| 3 | **Docs next to the code** | Markdown in `docs/` appears in the *Docs* tab and in search | Built |
| 4 | **API catalog** | Read the Orders API and see who uses it before changing it | Built |
| 5 | **CI visibility** | The service page shows its latest GitHub Actions runs | Built |
| 6 | **Access rules** | Only the owner can unregister a component | Built |
| 7 | **GitOps and monitoring of the portal** | A push deploys the portal; an alert fires when it is down | Built |
| 8 | **Recommended golden path** | "Java, microservices, Kubernetes" → best match with the reason | Built |
| 9 | **Options per project** | One team uses Consul and a database, another one does not | Built |
| 10 | **Form to running service** | The new service is deployed, and its pods appear on its page | Built |
| 11 | **Change a project** | A team adds Consul in the portal → a pull request shows every changed file | Built |
| 12 | **Existing projects** | An older Java project joins through a pull request | Built |
| 13 | **Safe updates** | One Java version rule opens a pull request for each affected project | Built |
| 14 | **Rules stay in force** | A team removes the image scan → the change is not deployed, and the old version keeps running | Built |
| 15 | **Alert messages** | A service goes down → a Discord message links to its dashboard | Built |
| 16 | **Logs and traces** | From an alert to the logs of that service | Planned (A6) |

---

## 8. Next step

Phase 14, milestone A6, step 2: logs of every service on its dashboard, see the
[design](design/adaptive-idp.md#14-a6-complete-observability-and-security).
