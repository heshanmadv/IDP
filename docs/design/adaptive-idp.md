# Adaptive golden paths: design

> Status: **A1 and A2 are built, A3 is in progress (section 11).** It is Phase 14 of the [master plan](../PLAN.md).

## 1. Problem and goal

Teams share a language but not a deployment shape. Two Spring Boot projects can differ in architecture
(monolith or microservices), target (Kubernetes or VM), registry, service discovery and monitoring. One fixed
template for each combination does not scale: 4 yes/no choices already mean 16 templates. Today, developers
copy files from an older project to find "the company way".

The goal: a developer gives requirements, the platform recommends a golden path, the developer changes the
options, and the platform creates a working project.

```text
Requirements (portal form)
   -> Matcher          recommends a golden path, with reasons (rules, no AI)
   -> Developer        sees what it includes, then accepts it or changes the needs
   -> Engine           checks rules, selects modules, creates files
   -> GitHub           new repository, or a pull request for an existing one
   -> GitHub Actions   test, build, scan, push the image
   -> Approval gate    checks the company rules again
   -> Deployment       Argo CD to Kubernetes, or Docker Compose on a VM
```

A later change takes the same way, starting with a pull request (section 11).

Test of success: **three teams get three different projects from two golden paths, without anyone writing deployment files.**

## 2. Golden path or template?

| | Template | Golden path |
|---|---|---|
| What it is | Starting files | The recommended way to build, deploy and run a project |
| Contains | Code, Dockerfile | Templates, build, deployment, security, monitoring, rules and docs |
| Used | Once, at the start | During the project's whole life, including updates |

- The platform team keeps a **small number** of golden paths, and many teams share them.
- Changing options creates a **project configuration**, not a new golden path. One team's choice never affects
  another team.
- When many teams choose the same options, the platform team can publish that combination as a new golden path.
- The platform can only offer an option that has a tested module. A team can add its own files for anything
  else, and the engine never overwrites those files.

## 3. Building blocks

| Block | Written by | Meaning |
|---|---|---|
| Golden path | Platform team | Recommended base with defaults, options and required items |
| Module | Platform team | One ability: Spring Boot, Kubernetes, JFrog, Consul ... |
| Company standards | Platform team | What is allowed, default or required for everyone |
| `idp.yaml` + `score/*.yaml` | Project team | What this project wants |
| `idp.lock` | Engine | What was generated, for safe updates |

### 3.1 Golden path

```yaml
apiVersion: idp/v1
kind: GoldenPath
metadata:
  name: java-microservices-kubernetes
  version: 1.0.0
  title: Java microservices on Kubernetes
fits: { language: java, architecture: microservices, target: kubernetes }
modules: [spring-boot, target-kubernetes]
options:
  registry:   { default: ghcr,  allowed: [ghcr, jfrog] }
  discovery:  { default: none,  allowed: [none, consul] }
  database:   { default: none,  allowed: [none, postgres] }
  monitoring: { default: basic, allowed: [none, basic, full] }
```

### 3.2 Project file

```yaml
apiVersion: idp/v1
kind: Project
metadata: { name: online-orders, owner: team-orders, system: online-shop }
requirements: { language: java, architecture: microservices, target: kubernetes }
goldenPath: java-microservices-kubernetes@1.0.0
options: { registry: jfrog, discovery: consul, monitoring: none }
services: [orders, payments]
environments: [dev]
```

### 3.3 Service file (Score format)

```yaml
apiVersion: score.dev/v1b1
metadata: { name: orders }
service:
  ports:
    http: { port: 8080, targetPort: 8080 }
containers:
  app:
    image: .
    resources:
      requests: { cpu: 50m, memory: 256Mi }
      limits: { memory: 512Mi }
```

### 3.4 Company standards

```yaml
apiVersion: idp/v1
kind: Standards
metadata: { version: 1.0.0 }
required: [image-scan, health-checks]
allowed: { javaVersion: [21, 25] }
rules:
  - id: prod-has-two-copies
    when: { environment: prod }
    require: { minReplicas: 2 }
```

`required` is also the company switch: add `monitoring`, and no team can turn monitoring off.

**Who wins:** project choice, then golden path default, then engine default. Company rules are checked last and always win.

### 3.5 Module

```yaml
apiVersion: idp/v1
kind: Module
metadata: { name: consul, version: 1.0.0 }
appliesWhen: { options.discovery: consul }
requires: [target-kubernetes]
conflicts: []
contributes:
  maven.dependencies:
    - org.springframework.cloud:spring-cloud-starter-consul-discovery
  spring.properties:
    spring.cloud.consul.host: consul.consul.svc
```

Modules must be able to share one file, such as `pom.xml`. So a module **contributes** to a named list, and the base module writes the file once. If two modules try to create the same file, the engine stops with an error.

**Adding JFrog, or any new tool, means adding one module folder and one allowed option. The engine does not change.**

## 4. How a golden path is matched

The platform recommends and the developer decides. Matching uses rules only, so the same answers always give
the same recommendation.

1. Remove golden paths where language, architecture or target don't fit.
2. Remove those that cannot offer a requested option.
3. Order the rest by how many requested options are already the default.
4. On a tie, show both. The developer decides.
5. If nothing fits, show the closest path and exactly what is missing.

```text
$ ./scripts/idp.sh recommend --language java --architecture microservices --target kubernetes --registry jfrog

Best match: java-microservices-kubernetes@1.0.0
  fits      language, architecture, target
  change    registry: ghcr -> jfrog
  included  image-scan, health-checks
Not suitable: java-monolith-vm@1.0.0
  architecture is monolith, you asked for microservices
  target is vm, you asked for kubernetes
```

## 5. Where the code goes

```text
IDP/
  platform/                          NEW: data only, read from GitHub
    schema/                          rules for each YAML file
    golden-paths/                    one file per golden path
    modules/<name>/module.yaml       plus templates/
    standards/company.yaml
    examples/                        orders, payments, billing, help-desk, old-shop + expected files
  portal/
    packages/golden-path-engine/     NEW: matcher, renderer, lock, command line
    packages/backend/src/goldenPathPlugin.ts NEW: preview API, approval results
    packages/backend/src/approvalGate.ts     NEW: approves new versions
    packages/backend/src/createProject.ts    NEW: action for the form
    packages/app/src/modules/goldenPath/     NEW: preview page in the form
  deploy/argocd/
    projects/                        NEW: one permission boundary per team
    apps/team-projects.yaml          NEW: deploys every registered project
  scripts/vm/                        NEW: deploys the VM projects
```

| Decision | Reason |
|---|---|
| The engine lives inside `portal/` | The portal image is built only from `portal/`. The earlier idea, `platform/renderer`, would not be included in the image. |
| Modules live outside `portal/` | A module change needs no new portal image, the same as the catalog today |
| The engine also works as a command | We can build and test it before touching the portal, and CI can run it |
| Templates use `<< name >>`, not `{{ name }}` | GitHub Actions, Helm and Argo CD already use curly brackets |

**A new private repository, `Adaptive-idp/idp-projects`**, holds one small file per project: its name, repository, team and approved commit. Argo CD reads this list to know what to deploy, and A5 uses it to find projects to update.

Why not let Argo CD scan the GitHub organization? The Argo CD documentation warns that GitHub can answer "not found" for a repository it cannot reach. Argo CD may then treat the project as deleted. A list that we control is safer, and a team cannot name another team's namespace.

## 6. Keeping projects separate, deployed and within the rules

### 6.1 Projects do not affect each other

- Each repository has its own `idp.yaml`, `score/` files and `idp.lock`, and names an exact golden path version.
- Each team deploys only to its own namespace.
- Every name in the cluster starts with the project name: service `payments` in project `online-orders` becomes
  `online-orders-payments`. Two projects of one team can then both have a `payments` service. The engine rejects
  names longer than 63 characters, the Kubernetes limit.
- On a VM, the project name is also the Docker Compose project name.

Projects of the **same team still share the team's memory limit**. The preview shows how much memory a new
project asks for, so the team can see whether its limit is enough.

### 6.2 Rules stay in force after creation

The engine applies the company rules when it creates files. Teams can edit files later, so the rules are checked
again before every deployment.

**Two kinds of generated files:**

| Kind | Example | May the team edit it? |
|---|---|---|
| Normal | Dockerfile, Kubernetes files, application code | Yes, if the result still meets the rules |
| Protected | `.github/workflows/idp-build.yaml` with the image scan | No. Extra steps go in the team's own workflow files. |

A module marks a file as protected with `mode: protected`. The [guide](../setup/phase-14-golden-paths.md) lists all modes.

**`idp check`** tests a project:

1. Protected files equal what the engine creates. This is possible because the same input always gives the same files.
2. Required items and company rules are met, such as health checks and two copies in production.
3. The build and the image scan passed for the commit that made the image.

It always reads the standards from the platform repository, never from a copy in the project.

**The approval gate:** the project's file in `Adaptive-idp/idp-projects` records the approved commit:

```yaml
name: online-orders
repository: https://github.com/Adaptive-idp/online-orders
team: team-orders
target: kubernetes
environment: dev
approvedCommit: 0000000000000000000000000000000000000000 # written by the gate
```

```text
Team merges a change
   -> the gate runs idp check on the new commit
        passed -> writes approvedCommit -> the new version is deployed
        failed -> nothing changes; the old version keeps running, and the reason is shown
```

Only the approved commit is deployed, on Kubernetes and on a VM. Teams cannot write to `idp-projects`, so they
cannot skip the gate. The gate is a scheduled task in the portal backend, which already contains the engine.
If the portal is down, running applications are not affected; only new releases wait.

**Why not only a required check in GitHub?** GitHub offers branch protection for private repositories only on paid
plans. `idp check` also runs on pull requests for fast feedback, and a company with a paid plan can make it
required there too.

Kyverno (A6) adds one more check inside the cluster, for changes that did not come through Git.

### 6.3 How each target is deployed

| | Kubernetes | VM |
|---|---|---|
| Deployed by | Argo CD | A small script on the VM, run by a timer |
| Reads | `approvedCommit` in `idp-projects` | The same file |
| New version | Applies the Kubernetes files | `docker compose pull`, then `up --wait`; a short interruption |
| Health check fails | Kubernetes keeps the old copies running | The script starts the previous approved commit again |

The VM script **pulls** changes, the same idea as Argo CD. GitHub's own runners cannot reach a VM in a private
network, and a self-hosted runner on the VM would let a workflow run any command there. Going back restores the
application version only, not database changes.

## 7. Relation to the research paper

The architecture follows the reference architecture in the preprint
[10.20944/preprints202608.0465.v1](https://doi.org/10.20944/preprints202608.0465.v1) (adesso and universities,
**not peer-reviewed**). It names six planes; all except the AI plane are mandatory there.

| Plane in the paper | Here | State |
|---|---|---|
| Developer Control | Backstage, `idp.yaml`, Score files | Portal exists, the rest is planned |
| Integration and Delivery | Engine (the paper's orchestrator), GitHub Actions, GHCR, Argo CD | Tools exist, the engine is planned |
| Resource | Kubernetes, VM, PostgreSQL | Kubernetes, VM and project databases exist |
| Observability | Prometheus and Grafana, later Loki and Tempo | Metrics exist, logs and traces are planned |
| Security | Image scan, approval gate, Sealed Secrets, team permissions, Kyverno | Sign-in and access rules exist, the rest is planned |
| AI | Left out for now | Not planned |

**Taken from the paper:** golden paths as versioned YAML, a declared description of needs, a rule-based engine
with repeatable results, security and observability as part of a golden path.

**Different here:** one shared platform with options instead of a platform for each project; a company may allow
teams to turn monitoring off; free tools instead of paid cloud services.

**Added here, not described in the paper:** onboarding existing projects, updates that keep a team's edits, a VM
example, exact file formats and a test plan.

## 8. Build or reuse

| Option | Decision | Reason |
|---|---|---|
| Backstage scaffolder | Use for the form and creating repositories | Creation only; it does not update projects |
| Score file format | Use for services | Open specification, works for Kubernetes and Docker Compose |
| `score-k8s` | Tested in A1, not used | Two runs give different files (see section 9) |
| `score-compose` | Not used | Its documentation says that it ignores memory limits and HTTP health checks |
| Copier | Borrow the update idea | Module composition and rules would still be ours |
| Kratix, Humanitec | Not used | Much heavier to run and learn |

## 9. A1: first generated project on Kubernetes

### Code

| Part | Files | What it does |
|---|---|---|
| Schemas | `platform/schema/*.json` | Reject a wrong file with a clear message |
| Engine | `golden-path-engine/src/` | `load`, `validate`, `resolve`, `render`, `lock`, `check` |
| Command | `golden-path-engine/src/cli.ts` | `idp validate`, `idp render`, `idp check`, `idp approve` |
| Golden path | `java-microservices-kubernetes.yaml` | The first one |
| Modules | `spring-boot`, `target-kubernetes`, `registry-ghcr`, `image-scan` | See below |
| Argo CD | `deploy/argocd/projects/`, `apps/team-projects.yaml` | Deploys registered projects |
| CI | `.github/workflows/platform-check.yaml` | Tests the engine and all examples |

The main engine functions:

```ts
resolve(project, goldenPath, standards): ResolvedProject   // options and rules applied
selectModules(resolved, modules): Module[]                 // sorted, conflicts checked
render(resolved, modules): GeneratedFile[]                 // no clock, no random, no network
createLock(files, platformCommit): Lock                    // version and hash of each file
check(files, resolved, modules): Problem[]                 // protected files and company rules
```

The same input must always give the same files. So passwords are never created inside `render`.

| Module | Creates |
|---|---|
| `spring-boot` | Maven project, one folder per service, a test, health endpoint, Dockerfile |
| `target-kubernetes` | Deployment, Service, health checks, limits, Kustomize files |
| `registry-ghcr`, `registry-jfrog` | Image names, login and push steps in the workflow |
| `image-scan` | Trivy step; the build fails on critical problems that have a fix |

The Dockerfile builds Java inside Docker, so Java and Maven are not needed on the laptop.

**Image versions and the lock file:** after each build, CI writes the new image tag to Git. That tag goes in its own file, which is **not** in `idp.lock`. Otherwise every deployment would look like a manual edit.

### First test: do we need our own Kubernetes module?
Score has an official tool, `score-k8s`, that creates Kubernetes files. Try it first with one service. Use it if it can produce health checks, limits, labels and Kustomize output that fit our rules. If not, write our own templates and keep only the Score file format.

**Result (version 0.25.0): we use our own templates.** `score-k8s` puts a random id in the labels of every new
project folder, so two runs differ, and it adds no health checks or security settings by itself. We keep the Score
file format.

### Manual steps
1. Create the private repository `Adaptive-idp/idp-projects`.
2. Give Argo CD read access to the organization's repositories (with a script like `create-secrets.sh`, so that no token is in Git).
3. Give the team namespaces permission to pull private images, with the same script.
4. Check free memory on the server, then apply the team limit change below.

**Memory problem to solve first:** each team is limited to 1 GiB today. Two Spring Boot services at 512 MiB each use all of it, so an update or a database cannot start. Change `infra/terraform/terraform.tfvars`:

```hcl
"team-orders" = {
  requests_memory = "1Gi"
  limits_memory   = "2Gi"
  limits_cpu      = "2"
}
```

### Done when
- One command creates the project, and running it twice gives identical files.
- Its GitHub build passes, including the scan.
- Argo CD deploys both services in `team-orders`, and their health checks pass.
- Removing the image scan makes `idp check` fail, and the change is not deployed.
- Two projects of one team can use the same service name.

In A1 and A2, a platform engineer runs `idp approve`, which runs the check and records the commit. Since A3, the portal does it automatically.

## 10. A2: options, second golden path and matching

Build in this order, one at a time:

| # | Add | Proof |
|---|---|---|
| 1 ✅ | Matcher and `idp recommend` | Correct path and reason for each example |
| 2 ✅ | `monitoring` modules: none, basic, full | Service appears in Prometheus; nothing is created for `none` |
| 3 ✅ | Sealed Secrets and `postgres` module | Service connects to its database; Git contains no readable password |
| 4 ✅ | `target-vm` and golden path `java-monolith-vm` | The VM script deploys an approved commit, and returns to the old version when the new one is unhealthy |
| 5 (built) | `registry-jfrog` module | Generated files are correct; a real push needs a JFrog account |
| 6 (built) | `consul` module, last | Two services find each other through Consul |

### Database decisions

- **One PostgreSQL per service that asks for one**, not one per project: services stay independent, and adding one later
  needs no change to a running database.
- **The engine encrypts passwords itself**, in the public Sealed Secrets format. The portal can use the same code in A3, and
  no extra tool is needed. `render` stays repeatable, because passwords are created by a separate command.
- **GitHub deploys the example to a small cluster** in `platform-check`, so the database, passwords and health checks are
  tested before a team uses a new version.

### VM decisions

- **The Compose file is protected.** Everybody who can write a Compose file can take over the machine. Teams change memory,
  processor, port and variables in the Score file.
- **cron starts the script**, because it needs no administrator rights. A lock prevents two runs at the same time.
- **An unhealthy commit is remembered**, so that it does not interrupt the application every 2 minutes.
- **A module can depend on the target**, for example `appliesWhen: { monitoring: [basic], target: [vm] }`. The same option can
  then mean different files on Kubernetes and on a VM.

### Consul decisions

- **Applications read, the platform writes.** Consul's own catalog sync copies the Kubernetes Services that ask for it, with
  their readiness. The usual way, where every application registers itself, would need one token per project, or would let
  any application pose as another.
- **No service mesh.** It would add a proxy to every pod, too much for this cluster.
- **A stopping copy keeps answering for 15 seconds**, longer than Consul and the callers need to notice it.
- **Installed for everyone, used only on request.** Without `discovery: consul`, a project contains nothing of it.

### JFrog decisions

- **No JFrog password in GitHub.** GitHub proves which repository is running (OpenID Connect), and JFrog returns a token for a
  few minutes. Shared secrets of an organization do not reach private repositories on GitHub Free anyway.
- **The company switches it on**, with one `jfrog:` line in the standards. Until then no golden path offers it, because
  the platform must never offer something that it cannot create. A module asks for this with `needs: [jfrog]`.
- **The registry module also sets the permissions of the build job**, so a JFrog project may not write GitHub packages.

### Monitoring levels

| Level | Kubernetes | VM |
|---|---|---|
| none | Nothing | Nothing |
| basic | Metrics collected, "service down" alert | Health check and metrics address |
| full | Basic, plus dashboard and more alerts | Not offered; central Prometheus comes in A6 |

### Done when: the three teams work

| | Orders | Payments | Billing |
|---|---|---|---|
| Golden path | Java microservices | Java microservices | Java monolith on VM |
| Registry | JFrog | GHCR | GHCR |
| Consul | Yes | No | No |
| Database | None | PostgreSQL | None |
| Monitoring | None | Full | Basic |

Run them one or two at a time on the server, because the cluster is limited to about 6 GB. Without a JFrog account, Orders runs with GHCR and its JFrog version is tested by comparing files.

## 11. A3: use it from the portal

### Order

| Step | Content | Done when |
|---|---|---|
| 1 ✅ | The form creates the project | A project is created from the portal |
| 2 ✅ | **See before you create:** golden path, reasons, contents and files | The developer sees all of it, and nothing exists on GitHub yet |
| 3 ✅ | The approval gate runs by itself | A green build is deployed without a command |
| 4 ✅ | Kubernetes tab on the service page | The page shows the pods and the golden path |
| 5 ✅ | **Change project:** a form that opens a pull request | Consul is switched on from the portal, and the team merges it |
| 6 ✅ | Node.js as a golden path; remove `templates/nodejs-service` | A Node.js project is created with the same form |

Why this order: the preview comes first because a developer must not create something unseen, and step 5 shows its changes
with the same parts. The gate comes before the change form, because every change also needs an approval.

### Create a project

```text
Page 1  Project       name, description, team, system
Page 2  Needs         language, architecture
Page 3  Options       registry, discovery, monitoring, services; or the port of a monolith
Page 4  Golden path   best match, why, what it includes, your changes, fixed rules,
                      memory, files to be created, and why the others do not fit
Page 5  Review        Create, or go back and change the needs
```

- **The backend chooses the golden path**, with the engine of the command line. The form only asks for needs, and the
  golden path decides where the project runs.
- **Each architecture has its own page of options**, so answers that no longer fit are dropped after a change.
- **The preview runs the same code as the creation**, so both give the same files. Encrypted passwords are the one
  exception, because they are new each time: the preview lists the file without its content.
- **The developer decides.** When several golden paths fit, the developer picks one. The choice goes to the creation step,
  which stops when that golden path has a new version by then.
- **No match is an answer too:** the page says what does not fit, and *Next* stays blocked.
- **The form repeats the choices of the golden paths**, and a test compares both.
- **The portal reads `platform/` from GitHub** for each project, and writes that commit into `idp.lock`.

### Change a project

Every change is a pull request in the project's repository. The portal never changes a running project directly.

| Change | Way |
|---|---|
| Application code | Clone, change, pull request |
| Options, new service, new database | The form *Change project*, or `idp.yaml` with `idp.sh render`. Both give the same result. |
| Remove a service or a database | Only by hand, because data can be lost |
| Another language, architecture or target | A new project |
| New company rule or golden path version | The platform team: *Update projects* (A5) |

```text
Page 1  Project       choose one of your team's projects
Page 2  Changes       the current choices, ready to edit
Page 3  Preview       files to add, update, remove; edited files that are kept
Page 4  Review        Open pull request
   -> the build tests the pull request
   -> the team reviews and merges it
   -> the gate approves the new commit, and it is deployed
```

- **Edited files are kept**, with the rules of `idp render`. The pull request lists them, because the team may have to add
  the change by hand.
- **Only `idp.yaml` and `score/` say what the project wants.** The form changes these two and lets the engine do the rest.
- **A project with an older golden path version is refused** with a clear message, until the platform team updates it (A5).
- **Only the team of the project, or the platform team, may do it.** The team comes from `idp-projects`, not from the form.
- **The preview has an id**, a hash of its result. The action makes the change again and stops when the id is different, so
  the pull request is always what the developer saw. New passwords and the platform commit do not count.
- **One commit, made through the GitHub API** on the exact commit that was read. One open change for each project.

### Code

| Part | Work | Step |
|---|---|---|
| `createProject.ts` in the backend, `templates/adaptive-project` | `idp:create-project` checks the team and creates the files; the form | 1 ✅ |
| `golden-path-engine/src/preview.ts`, `goldenPathPlugin.ts` in the backend | `POST /api/golden-path/preview`: golden path, reasons, contents, files | 2 ✅ |
| `newProject.ts` in the backend | Team check and input of the engine, for the preview and the creation | 2 ✅ |
| `packages/app/src/modules/goldenPath` | Form page that shows the preview | 2 ✅ |
| `approvalGate.ts`, `projectRegistry.ts` in the backend | Scheduled approval gate; reads and writes `idp-projects` | 3 ✅ |
| Action `idp:register-project` | Adds a new project to `idp-projects`, without an approved commit | 3 ✅ |
| `ApprovalCard.tsx` in `packages/app/src/modules/goldenPath` | Result and reasons on the service page | 3 ✅ |
| `portal/app-config*.yaml`, `deploy/k8s/portal/` | Kubernetes connection with a read-only service account; logs only for the platform team until A6 | 4 ✅ |
| `golden-path-engine/src/change.ts` | Applies the new choices to existing files; also used by A4 and A5 | 5 ✅ |
| `changeProject.ts`, `pullRequest.ts` in the backend | `GET /projects`, `POST /changes/preview`, and the action `idp:change-project` that opens the pull request | 5 ✅ |
| `templates/change-project`, three pages in `packages/app/src/modules/goldenPath` | The form | 5 ✅ |
| `platform/modules/nodejs`, golden path `nodejs-microservices-kubernetes`, example `help-desk` | The second language. Shared modules read the `values` of the language module | 6 ✅ |

The team check must happen in the backend action, not only in the form, because a form can be bypassed.

### Done when
- The developer sees the golden path, the reasons and the files before anything is created.
- Filling in the form ends with a running service.
- The service page shows its pods and its golden path.
- A user cannot create or change a project of another team.
- The gate deploys a correct change without manual work, and shows the reason when it stops one.
- A change in the portal opens a pull request, and a file that the team edited is still the same after it.

Not part of step 6: a database, Consul or a VM for Node.js. They come when a team needs them.

## 12. A4: existing projects ✅

1. The form takes the repository. The user must be a member of the team, and must have write access to it on GitHub.
2. The engine looks for `pom.xml`, `@SpringBootApplication`, Dockerfiles, builds, Compose and Kubernetes files.
3. It suggests a golden path and the names of the services. The developer corrects it.
4. The portal registers the project, and opens a pull request with **only missing files**. Existing files are never replaced;
   differences and missing libraries are listed in the pull request text.

| Decision | Reason |
|---|---|
| `existingCode` in `idp.yaml` says where the code is | No code has to move, and every later change still starts from `idp.yaml` |
| Module `spring-boot-existing` takes the place of `spring-boot` | The other modules do not need to know that a project is older |
| Settings are in a file next to the application, not inside it | The platform works without a change of the code |
| The team adds missing libraries itself, and the build checks them | The platform would have to edit `pom.xml` |
| Registered before the pull request, without an approved commit | Nothing is deployed before its first approval |
| The approval gate reads only the files that it checks | An older repository can have thousands of files, or very large ones |

| Code | Purpose |
|---|---|
| `golden-path-engine/src/maven.ts` | Finds the applications, also in a build with several modules |
| `golden-path-engine/src/adopt.ts` | Suggestion, missing files and advice |
| `adoptProject.ts` in the backend | `POST /existing/inspect`, `POST /existing/preview`, action `idp:adopt-project` |
| `ExistingProjectField.tsx`, `templates/adopt-project` | The form |
| `platform/examples/old-shop` | An older project (Java 11, Spring Boot 2.7), built and started on GitHub at each change |

**Done when:** a pull request is open on a copy of a real older Java project, and its build passes.

## 13. A5: safe updates ✅

In A3 a team changes **its own** project. Here the platform team changes a rule or a golden path, and **every affected
project** gets a pull request.

| File state | Action |
|---|---|
| Same as in `idp.lock` | Replace with the new version |
| Edited by the team | Keep it; show the difference in the pull request |
| Protected and edited | Restore it through the pull request, and say why |
| Deleted by the team | Don't create it again; mention it |
| New in the golden path | Add it |

```text
Page 1  Reason        what is new, and what the teams should test
Page 2  Projects      who needs the update, with every changed file; who is up to date; who has an open pull request
Page 3  Review        Open pull requests
```

| Decision | Reason |
|---|---|
| A person starts it, not a timer | The platform team decides when, collects several rules, and explains them |
| A project is affected when its **result** is different | No list of "who uses Java": a Node.js project is left out by itself |
| `idp.lock` has the platform commit, and the portal reads that older platform too | The pull request says "Java 21 -> 25", and shows only the platform's part of a change in an edited file |
| Only commits from our own `main` are read as an older platform | A team can write anything into `idp.lock` |
| An allowed choice in `idp.yaml` stays | The team made it on purpose |
| One project with a problem does not stop the others | The result has one line for each project |

| Code | Purpose |
|---|---|
| `golden-path-engine/src/update.ts` | Moves a project to the current versions; the rules for files are shared with *Change project* |
| `updateProjects.ts` in the backend | `GET /updates`, action `idp:update-projects` |
| `UpdatesField.tsx`, `templates/update-projects` | The form. Its tag `infra` limits it to the platform team, and the backend checks the group again |
| `idp.sh examples` | Creates the expected files of the examples again after a rule change |

**Done when:** changing the Java version in the standards opens a pull request on each affected project, and a deliberately edited Dockerfile is not overwritten.

## 14. A6: complete observability and security

One step at a time. The memory of the cluster is checked before each step that adds a program.

| Step | Work |
|---|---|
| 1 ✅ | Alert messages in Discord, each with a link to one dashboard that every service has |
| 2 | Loki: the logs of the service on that dashboard, and an alert when the approval gate stops |
| 3 | Metrics and alerts for projects on a VM |
| 4 | Kyverno in report-only mode |
| 5 | Tempo, only if memory allows |

| Add | Purpose | Memory use |
|---|---|---|
| Loki | Search logs by service | Measure before keeping it |
| Tempo | Follow one request through services | Only if memory allows |
| Kyverno | Reject workloads that break company rules | Start in report-only mode |
| Monitoring for VMs | Collect metrics from VM projects | Small |
| Alert messages | Send alerts to email or chat | Very small |

**Done when:** from one alert you can open the dashboard and then the logs of the same service.

**Not included:** AI, FinOps, approvals, Tech Radar and PagerDuty.

## 15. Tests

| Test | What it proves |
|---|---|
| Schema tests | Wrong input gives a clear message |
| Matcher tests | Requirements give the expected path, including ties and no match |
| Snapshot tests | Generated files equal the stored expected files |
| Repeat test | Two runs give identical files |
| Conflict tests | Bad combinations stop |
| Build test | Generated projects really compile, and their images build |
| Manifest check | Kubernetes accepts the files |
| Rule tests | A removed scan, health check or limit is found, for both targets |
| Update tests | Normal files edited by a team are never overwritten |
| Preview test | The preview lists exactly the files that are then created |
| Permission tests | A team cannot create or change a project of another team |

Not every possible combination is tested. We test the three example teams, plus each option by itself.

## 16. What to measure

Record these from A1:

- Time from form to running service
- Number of files the developer wrote by hand
- Share of generated files that teams edited
- Number of golden paths compared with number of different results

## 17. Decisions

| Decision | Choice |
|---|---|
| Spring Boot version | 4.2.1, the default of start.spring.io when A1 started |
| Java | 21 as default, 25 allowed |
| Build tool | Maven |
| Where generated files live | In the project's own repository |
| VM target | Docker Compose first, EC2 when an AWS account exists |
| Can teams disable monitoring? | Yes; the company can change it |
| Project for the A4 test | A copy of a real older Java project |

## 18. Risks

| Risk | Response |
|---|---|
| Not enough server memory | Check before each step; run fewer examples; skip Tempo |
| Consul library may not support the chosen Spring Boot version | Check compatibility before writing the module |
| Too many options | Add an option only with a module and a test |
| The gate stops working | Running applications are not affected; the service page has no result, and an alert fires when the portal is down (an own alert for the gate comes with A6) |
| The token has wide access | Limited tokens now; a GitHub App before company use |
| Building the portal form too early | A3 starts only after A2 works from the command line |

## 19. Sources

- [Score specification](https://docs.score.dev/docs/score-specification/score-spec-reference/) and [repository](https://github.com/score-spec/spec)
- [Backstage: writing custom actions](https://backstage.io/docs/features/software-templates/writing-custom-actions)
- [Argo CD: SCM provider generator](https://argo-cd.readthedocs.io/en/release-3.6/operator-manual/applicationset/Generators-SCM-Provider/)
- [GitHub: protected branches and plans](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches)
- [GitHub: secure use of self-hosted runners](https://docs.github.com/en/actions/reference/security/secure-use)
- [Trivy security advisory, March 2026](https://github.com/aquasecurity/trivy/security/advisories/GHSA-69fq-xp46-6x23)
- [Spring Boot supported versions](https://github.com/spring-projects/spring-boot/wiki/Supported-Versions)
- [Adaptive IDP paper (preprint, not peer-reviewed)](https://doi.org/10.20944/preprints202608.0465.v1)
