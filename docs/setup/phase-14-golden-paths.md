# Phase 14 - Golden paths: create and change projects

## Result
One command turns `idp.yaml` and one Score file per service into a complete Java or Node.js project: code with tests,
Dockerfile, build with image scan, deployment files and catalog entries. Only a commit that passed the company
rules is deployed: by Argo CD on Kubernetes, or by a small script on a VM.

```
idp.yaml + score/*.yaml -> idp render -> git push -> GitHub builds and scans -> approval gate -> Argo CD or VM deploys
```

## Files
| File | Purpose |
|---|---|
| `platform/golden-paths/` | the golden paths: modules, options and their defaults |
| `platform/modules/<name>/` | one ability each, with its templates |
| `platform/standards/company.yaml` | rules and versions for every project |
| `platform/examples/<name>/` | an example, and the files the engine must create for it |
| `portal/packages/golden-path-engine/` | the engine; start it with `scripts/idp.sh` |
| `deploy/k8s/portal/rbac.yaml` | what the portal may read in the cluster |
| `deploy/argocd/projects/` | what each team may deploy, and where |
| `deploy/argocd/apps/team-projects.yaml` | deploys every approved project |
| `deploy/argocd/apps/sealed-secrets.yaml` | decrypts passwords inside the cluster |
| `deploy/argocd/apps/consul.yaml` | installs Consul and copies the services to it |
| `templates/adaptive-project/template.yaml` | the form *New project* in the portal |
| `templates/change-project/template.yaml` | the form *Change project*; its pages are in `portal/packages/app/src/modules/goldenPath/` |
| `portal/packages/backend/src/createProject.ts` | checks the team and creates the files for the form |
| `portal/packages/backend/src/changeProject.ts` | checks the team, shows a change and opens the pull request |
| `templates/update-projects/template.yaml` | the form *Update projects*, only for the platform team |
| `portal/packages/backend/src/updateProjects.ts` | finds the projects that need an update, and opens the pull requests |
| `portal/packages/backend/src/approvalGate.ts` | the approval gate: checks every new version and approves it |
| `scripts/get-seal-certificate.sh` | gets the public certificate that encrypts them |
| `scripts/vm/` | installs and runs the deployment script of a VM |
| `scripts/server/create-project-secrets.sh` | gives the cluster read access to private repositories and images |
| `scripts/server/add-jfrog-login.sh` | gives the cluster read access to images in JFrog |

## Commands
| Command | What it does |
|---|---|
| `./scripts/idp.sh recommend --language java --architecture microservices --target kubernetes` | finds the golden path for your needs, with reasons; add wishes such as `--registry ghcr` |
| `./scripts/idp.sh validate <folder>` | checks `idp.yaml` and `score/`, changes nothing |
| `./scripts/idp.sh render <folder>` | creates or updates the files; keeps files that the team edited |
| `./scripts/idp.sh secrets <folder>` | creates encrypted passwords for new databases |
| `./scripts/idp.sh check <folder>` | tests the project against the company rules |
| `./scripts/idp.sh approve <folder> --registry <folder>` | the same check as the approval gate, by hand: for the first version of a project that was not made with the form, or when the portal is down |
| `./scripts/idp.sh examples` | after a change in `platform/`: creates the expected files of all examples again |

## Set up once
Replace `<user>@<server>` with your server login. Never paste a token into a chat or a file.

1. **GitHub, organization `Adaptive-idp`:** create the private repository `idp-projects`, with a README so that
   the branch `main` exists. Only platform engineers may write to it.
   Then open the organization's **Settings -> Packages -> Package creation** and check that **Private** is
   ticked, so that the builds may create image packages.
2. **GitHub, your settings -> Developer settings:** create two tokens.

    | Token | Settings |
    |---|---|
    | Fine-grained | Resource owner `Adaptive-idp`, all repositories, *Contents: read* and *Actions: read* |
    | Classic | only `read:packages` (GitHub packages do not accept fine-grained tokens) |

3. **Laptop:** copy the files to the server.
   ```bash
   cd ~/projects/IDP && scp scripts/server/create-project-secrets.sh <user>@<server>:~/idp/
   ```
   ```bash
   scp infra/terraform/terraform.tfvars <user>@<server>:~/idp/terraform/
   ```
4. **Server:** check the free memory. The example uses up to 1.3 GiB, and 2.3 GiB for a short time during an update.
   ```bash
   free -h
   ```
5. **Server:** give `team-orders` room for two Java services, a database and updates. The plan must show **one** change.
   ```bash
   cd ~/idp/terraform && terraform apply
   ```
6. **Server:** type the user name and the two tokens.
   ```bash
   bash ~/idp/create-project-secrets.sh
   ```

## Create a project from the portal (A3)
1. **Portal:** *Create* -> **New project** -> *Choose*. Fill in *Project*, *Needs* and *Options*.
2. **Portal:** the page *Golden path* shows what the platform would create: why this golden path, what it includes, your
   changes, the memory and every file. Click a file to read it. Go back to change something. Nothing exists on GitHub yet.
3. **Portal:** *Review*, then *Create*. All four steps must become green: files, repository, registration, catalog. *Build* opens the GitHub build.
4. **GitHub:** wait until all jobs of `idp-build` are green, including `record-version`.
5. **Portal:** open the page of the service. Within about 2 minutes, the card *Approval* says that the newest version is
   approved. Argo CD or the VM then deploys it within a few minutes.

- The portal chooses the golden path with the same engine as `idp.sh recommend`, and also creates the database passwords.
- The preview and the creation use the same code, so both give the same files. Only the encrypted passwords are new each time.
- When several golden paths fit, you choose one. When none fits, the page says why, and the form does not continue.
- Only a member of the team, or the platform team, can create a project for it. The server checks it, not only the form.
- The portal reads `platform/` from the branch `main` on GitHub. A change there works without a new portal image.
- A test fails when the form offers something else than the golden paths. So after a change in
  `platform/golden-paths/`, or after switching on JFrog, also change the form.
- The team needs a namespace with enough free quota: `kubectl describe quota -n <team>`.

## Change a project from the portal (A3)
1. **Portal:** on the page of a service, the card *Approval* -> **Change this project**. Or *Create* -> **Change project**.
2. **Portal:** *Changes* shows the current choices. Change an option, add a service, or give a service a database.
3. **Portal:** *Preview* shows every file that is added, updated or removed. Click a file to see the difference.
4. **Portal:** *Review*, then *Open pull request*. The link to it appears when the step is green.
5. **GitHub:** `idp-build` tests the pull request. Look at it with your team, and merge it when it is green.
6. **Portal:** when the build on `main` is green too, the card *Approval* says that the newest version is approved.

- **Nothing runs differently before the merge.** To cancel a change, close the pull request.
- **Files that your team edited stay as they are.** The preview and the pull request list them, with the lines to add by hand.
  Protected files are the exception: they are restored.
- **One open change for each project.** Two of them would conflict in `idp.lock`. If other commits on `main` cause a
  conflict, close the pull request and make the change again.
- **If the project changes after your preview**, nothing is opened, and you look at the preview again.
- **Not possible here:** removing a service or a database, because data can be lost, and another language, architecture or target.
- Only a member of the team, or the platform team, can change a project. The server takes the team from `idp-projects`.
- **Memory:** the preview shows the new total. An update needs room for one more copy of a service, so look at the free quota first:
  `kubectl describe quota -n <team>`.

## Update all projects after a rule change (A5)
The platform team changes a company rule or a golden path. Every project that it concerns then gets a pull request.
This example moves the company from Java 21 to Java 25.

1. **Laptop:** change the rule in `platform/standards/company.yaml`:
   ```yaml
   javaVersion: { default: 25, allowed: [21, 25] }
   ```
2. **Laptop:** create the examples again. `git diff` then shows what every project will get.
   ```bash
   cd ~/projects/IDP && ./scripts/idp.sh examples && git diff --stat
   ```
3. **GitHub:** commit and push. `Platform check` builds and starts the examples with the new rule. Continue when it is green.
4. **Portal:** *Create* -> **Update projects**. Say what is new and why: the teams read this in their pull request.
5. **Portal:** *Projects* lists who needs the update. *Show changes* shows every file. Leave out a project if you want to.
6. **Portal:** *Review* -> **Open pull requests**. The result has a link for each project.
7. **Teams:** each team tests and merges its own pull request. Until then, its running version stays.

| File in the project | What the update does |
|---|---|
| Not edited | Replaces it with the new version |
| Edited by the team | Keeps it. The pull request shows the platform's change, to add by hand |
| Deleted by the team | Does not create it again, and says so |
| Protected and edited | Restores it, and says so |
| New in the golden path | Adds it |
| Belongs to the team, such as application code and `README.md` | Never touches it |

- **A choice in `idp.yaml` wins.** A project with `settings: { javaVersion: 21 }` stays on 21 while 21 is in `allowed`.
  When you remove 21 from `allowed`, the update changes that line too.
- **New golden path version:** when a change adds or removes files or options, raise `version` in `platform/golden-paths/`.
  Projects with the old version then need the update before their next deployment.
- **A changed protected file** (for example the build with the image scan) also blocks new deployments of a project until
  its update is merged. Running versions are not affected.
- **One open change for each project.** A project with an open pull request of the portal is left out: merge or close that first.
- **Only the platform team** can use the form. The server checks it again.
- **Several rules together:** push them all, then open the form once.

## The approval gate
Every 2 minutes, the portal looks at the newest commit on `main` of each project in `idp-projects`. It runs the same
checks as `idp.sh approve`: company rules, protected files, a finished build, and images that are not older than the code.

- **Passed:** it writes the commit to `idp-projects`, and the new version is deployed. Nobody types a command.
- **Not passed:** nothing changes and the old version keeps running. The card *Approval* on the service page shows the reason.
  While a build is running, this is normal: the card waits for it.
- **A new project from the form** is registered automatically. A project made in another way needs `idp.sh approve` once.
- **The team in `idp-projects` counts.** A project cannot move itself to another team; the platform team changes the file.
- **Stop all new deployments:** set `idp.automaticApproval` to `false` in `deploy/k8s/portal/app-config.cluster.yaml` and push.
- **Go back to an older version:** revert the change in the project with `git revert` and push. Do not edit
  `approvedCommit` by hand: the gate would approve the newest commit again.
- The gate uses `GITHUB_TOKEN` of the portal. It needs the same scopes as for creating projects, and write access to `idp-projects`.
- A portal on a laptop never approves anything.

## See the running service
The page of a service that runs on Kubernetes has two places to look at:

- **Overview**, card *Approval*: the golden path, and if the newest version is approved.
- **Tab *Kubernetes***: the pods, their state and restarts, and the reason when something is wrong. Databases have it too.

The portal reads the cluster with its own service account. `deploy/k8s/portal/rbac.yaml` allows only reading, and no passwords.
Everybody who can sign in sees the state of the pods. **Logs and events are only for the platform team**, because the plugin
cannot limit them to one team; every team gets its own logs in A6. Projects on a VM have no such tab.

## Create a project with commands
1. **GitHub:** create the private repository `Adaptive-idp/online-orders`, completely empty.
2. **Laptop:** create the project and check it.
   ```bash
   cd ~/projects && cp -r IDP/platform/examples/online-orders/input online-orders
   ```
   ```bash
   ./IDP/scripts/idp.sh render online-orders && ./IDP/scripts/idp.sh check online-orders
   ```
3. **Laptop:** push it.
   ```bash
   cd ~/projects/online-orders && git init -b main && git add -A && git commit -m "Create project"
   ```
   ```bash
   git remote add origin https://github.com/Adaptive-idp/online-orders.git && git push -u origin main
   ```
4. **GitHub:** wait until all jobs of `idp-build` are green. The last one, `record-version`, commits the new
   image version. Approving earlier is refused.
5. **Laptop, only for the first version:** approve it, which also registers it. Type the fine-grained token when asked; it is not shown or stored.
   ```bash
   cd ~/projects && git clone https://github.com/Adaptive-idp/idp-projects.git
   ```
   ```bash
   read -rsp "Token: " GITHUB_TOKEN && export GITHUB_TOKEN && ./IDP/scripts/idp.sh approve online-orders --registry idp-projects; unset GITHUB_TOKEN
   ```
   ```bash
   cd idp-projects && git add -A && git commit -m "Approve online-orders" && git push
   ```
6. **Server:** Argo CD looks for changes every few minutes. Both pods must become `1/1 Running`.
   ```bash
   kubectl get pods -n team-orders -w
   ```

## Check
- Running `idp.sh render` again changes nothing.
- Remove the scan step from `.github/workflows/idp-build.yaml` and push: the card *Approval* shows the reason, and
  the old version keeps running. `idp.sh render` restores the file.
- A second project of the same team can also have a service `payments`: its name in the cluster is different.

## Which files may a team edit?
| Mode | Example | Rule |
|---|---|---|
| normal | `Dockerfile`, `deploy/k8s/base/orders.yaml` | may be edited; updates then keep the team's version |
| protected | `idp-build.yaml`, `kustomization.yaml` in `base` and `env` | must stay as created |
| once | `src/`, the service's `pom.xml` | created once, then owned by the team |
| recorded | `deploy/k8s/images/kustomization.yaml` | written by the build |

Own Kubernetes files go in `deploy/k8s/extra/`.

## Known limits
- One environment of a project is deployed, because a team has one namespace. `--environment` chooses it.
- Everything in the cluster can read the metrics of a service. They contain no customer data.
- Volumes and placeholders in a Score file are refused, not ignored. So are databases other than PostgreSQL.
- An image is trusted because its build passed. Someone who may write to the organization's packages could still
  replace an image. Signed images would close this gap.
- To remove a project from the cluster, delete its file in `idp-projects`.

## Recommendation (A2)
`recommend` uses fixed rules, so the same needs always give the same answer.

1. A golden path must fit the language, architecture and target, and offer every wish.
2. The path that needs the fewest changes to its defaults wins. On a tie, all are shown and you decide.
3. If nothing fits, the closest path is shown with exactly what is missing.

It never recommends a combination that `render` would refuse. Copy the two lines it prints into `idp.yaml`.

## Monitoring (A2)
Choose the level in `idp.yaml`, for example `options: { registry: ghcr, monitoring: full }`.

| Level | What the project gets |
|---|---|
| `none` | nothing |
| `basic` (default) | Prometheus reads the metrics every 30 seconds; an alert when a service is down |
| `full` | basic, plus a Grafana dashboard and alerts for errors, slow answers, memory, restarts and missing metrics |

- The files are in `deploy/k8s/monitoring` and are protected. Add your own alerts (`PrometheusRule`) in `deploy/k8s/extra`.
- To stop teams from choosing `none`, add `monitoring` to `required` in `platform/standards/company.yaml`.
- Alerts are sent to Discord, see [phase 13](phase-13-monitoring.md#send-alerts-to-discord-a6). Your own ones need the labels `team`, `project` and `service`.
- Every service has the Grafana dashboard **Service**, also with `basic`.

## Database (A2)
A service asks for a database in its Score file, and `idp.yaml` says which kind:

```yaml
# score/payments.yaml
resources:
  db: { type: postgres }
```
```yaml
# idp.yaml
options: { registry: ghcr, monitoring: full, database: postgres }
```

- Each of these services gets its **own** small PostgreSQL. Its user `app` has no admin rights.
- Spring Boot connects by itself. Put SQL files in `src/main/resources/db/migration`, for example
  `V1__create_payment.sql`; they run once, when the service starts. Never change a file that already ran: add `V2__...`.
- Tests use a database in memory, so a build needs no PostgreSQL.
- `idp.sh secrets` writes random passwords into `deploy/k8s/database/<service>-password.yaml`. Only the cluster can
  decrypt them, so this file belongs in Git. A copy does not work for another team or name.

**Set up once**

1. **Laptop:** push the `IDP` repository and wait about 5 minutes: Argo CD installs `idp-sealed-secrets`.
2. **Laptop, then server:** steps 3 to 5 of *Set up once*, only for `terraform.tfvars`.
3. **Laptop:** get the public certificate of the cluster, then commit it.
   ```bash
   cd ~/projects/IDP && IDP_SERVER=<user>@<server> bash scripts/get-seal-certificate.sh
   ```
   ```bash
   git add platform/cluster && git commit -m "Add certificate for passwords" && git pull --rebase && git push
   ```

**Add a database to `payments` of `online-orders`**

1. **Laptop:** change the two files, then create everything.
   ```bash
   cd ~/projects/online-orders && git pull
   ```
   ```bash
   sed -i 's/@1.1.0/@1.2.0/; s/monitoring: full }/monitoring: full, database: postgres }/' idp.yaml
   ```
   ```bash
   printf 'resources:\n  db: { type: postgres }\n' >> score/payments.yaml
   ```
   ```bash
   cd ~/projects && ./IDP/scripts/idp.sh render online-orders && ./IDP/scripts/idp.sh secrets online-orders && ./IDP/scripts/idp.sh check online-orders
   ```
   ```bash
   cd online-orders && git add -A && git commit -m "Add database to payments" && git push
   ```
2. **GitHub and laptop:** wait for `idp-build`, then for the card *Approval*.
3. **Server:** the database pod must be `1/1 Running`, and the answer must contain `"status":"UP"`.
   ```bash
   kubectl get pods -n team-orders
   ```
   ```bash
   kubectl exec -n team-orders deploy/online-orders-payments -- wget -qO- http://127.0.0.1:8081/actuator/health
   ```

**Limits**

- There are no backups yet. A company should use a managed database, or add backups first.
- When a project or its database is removed, the data volume stays in the cluster.
- A new password file does not change the password inside an existing database.
- A new cluster has a new key: get the certificate again, delete the password files and run `idp.sh secrets`.

## Add an existing project (A4)
An older Spring Boot project joins with a pull request that has **only the missing files**. The platform never changes
the code, and never replaces a file that is there already.

**Before:** the repository must be in the organization, with the branch `main` and a name in lowercase letters, digits and
dashes. You need write access to it on GitHub. It must build with Maven.

1. **Portal:** *Create* -> **Add existing project**. Type the name or address of the repository, and choose the team.
2. **Portal:** *Needs* shows what was found (Java and Spring Boot version, applications, own Dockerfiles, builds and
   Kubernetes files) and suggests a golden path. Correct it: golden path, options, names of the services.
3. **Portal:** *Preview* shows what you must add to `pom.xml`, and every new file. Then *Review* -> **Open pull request**.
4. **GitHub:** add the missing lines to the branch of the pull request. Until then its build fails, and says why.
5. **GitHub:** when `idp-build` is green, merge it. From now on it is like every other project: approval, deployment,
   monitoring, and *Change project*.

| New file | Purpose |
|---|---|
| `idp.yaml` | The part `existingCode` says where the code of each service is |
| `services/<name>/Dockerfile` | Builds your code with your tests, and checks that it has health checks and metrics |
| `services/<name>/idp.properties` | Port, health and metrics settings. They win over the ones in the application |
| `deploy/`, `score/`, `idp-build.yaml` | The same as in a new project |

- **Who may do it:** a member of the team who may also write to the repository. GitHub decides the second part, because
  the portal itself can read every repository of the organization.
- **Java:** older code is built and started with the company's Java version. Spring Boot must be 2.7 or newer.
- **Database:** a new PostgreSQL database is empty. For your own database, set `SPRING_DATASOURCE_URL` in `variables` of
  `score/<name>.yaml`. Never put a password there.
- **Another service later:** add its code, then its name in `services` and `existingCode` of `idp.yaml` and a file in `score/`.
- **Not possible yet:** Gradle, other languages, and Consul.

### How it works
The module `spring-boot-existing` has `replaces: spring-boot`. When `idp.yaml` has `existingCode`, the engine uses it in
place of the module that creates code. All other modules stay the same. For another language, add a module like that.

## Node.js microservices (A3)
The golden path `nodejs-microservices-kubernetes` creates one [Fastify](https://fastify.dev) application per service.
Choose *Node.js with Fastify* in the form *New project*. Everything around the code is the same as for Java: build with
image scan, approval gate, Argo CD, dashboard and alerts.

| File of a service | Purpose | Who changes it |
|---|---|---|
| `src/app.js` | your routes | your team |
| `src/index.js`, `test/app.test.js` | the start, and the first tests | your team |
| `package.json`, `package-lock.json` | libraries with exact versions | your team |
| `src/idp.js` | health checks, metrics, clean stop | the IDP |
| `Dockerfile` | tests and builds; the final image has no npm | the IDP |

- **Add a library:** run `npm install <library>` in the folder of the service, and commit both `package` files.
- **Metrics** have the same names as in Java, so both languages use the same alerts and dashboard.
- **Memory:** 256 MiB for each service, half of a Java service.
- **Not offered yet:** a database, Consul, and a monolith on a VM. The page *Golden path* says so. Services in the same
  namespace call each other by their Kubernetes name, for example `http://help-desk-tickets:8080`.

### How a language fits in
A language is one module. Its `values` tell the shared modules what they need: the health and metrics addresses, how long a
start may take, the memory and the text for the README. So `target-kubernetes`, `monitoring` and `backstage` do not know
any language. For a new one, copy `platform/modules/nodejs/`, add a golden path and an example, and add it to the form.

## Java monolith on a VM (A2)
The golden path `java-monolith-vm` creates one Spring Boot application that runs with Docker Compose, without Kubernetes.
Any Linux machine with Docker can be the VM. Here it is the university server, next to the cluster but not inside it.

A script on the VM, `~/idp-vm/deploy.sh`, runs every 2 minutes and reads the same list of approved commits as Argo CD:

| Situation | What it does |
|---|---|
| New approved commit | downloads the image, starts it, waits until it is healthy |
| New version is not healthy after 5 minutes | starts the previous version again; tries again only after a new commit is approved |
| Project removed from `idp-projects` | stops and removes it |

**Create the example `billing`**

1. **Server:** check that it can be the VM: Docker Compose must be 2.22 or newer, and the second command must print nothing.
   ```bash
   docker compose version
   ```
   ```bash
   ss -tln | grep ':18100 '
   ```
2. **GitHub:** create the private repository `Adaptive-idp/billing`, completely empty.
3. **Laptop:** create the project and push it.
   ```bash
   cd ~/projects && cp -r IDP/platform/examples/billing/input billing
   ```
   ```bash
   ./IDP/scripts/idp.sh render billing && ./IDP/scripts/idp.sh check billing
   ```
   ```bash
   cd billing && git init -b main && git add -A && git commit -m "Create project"
   ```
   ```bash
   git remote add origin https://github.com/Adaptive-idp/billing.git && git push -u origin main
   ```
4. **GitHub:** wait until all jobs of `idp-build` are green.
5. **Laptop, only for the first version:** approve it with the fine-grained token.
   ```bash
   cd ~/projects && read -rsp "Token: " GITHUB_TOKEN && export GITHUB_TOKEN && ./IDP/scripts/idp.sh approve billing --registry idp-projects; unset GITHUB_TOKEN
   ```
   ```bash
   cd ~/projects/idp-projects && git add -A && git commit -m "Approve billing" && git push
   ```
6. **Laptop, only once:** copy the scripts to the VM.
   ```bash
   cd ~/projects/IDP && ssh <user>@<server> mkdir -p idp-vm && scp scripts/vm/*.sh <user>@<server>:idp-vm/
   ```
7. **Server, only once:** type the user name and the same two tokens as for the cluster. It then deploys `billing`.
   ```bash
   bash ~/idp-vm/install.sh
   ```
8. **Server:** the answer must contain `"status":"UP"`.
   ```bash
   curl http://127.0.0.1:18100/actuator/health
   ```

**Limits**

- A new version means a short interruption, because one copy stops before the next one starts. An environment that
  needs two copies, such as `prod`, is refused.
- The application answers only on the VM itself. Put a reverse proxy with HTTPS in front of it, or set `VM_ADDRESS`
  in `~/idp-vm/config` to another address of the VM.
- `basic` monitoring offers metrics at `/actuator/prometheus`, but nothing collects them until A6. There is no database option.
- Going back restores the application only, not data that a new version changed.
- Every VM with this script runs all VM projects. Selecting projects per VM is needed before a second VM is added.
- The tokens are in `~/idp-vm`, readable only by your user and administrators. To stop everything, delete the line in
  `crontab -e`.

## JFrog instead of GHCR (A2)
A team chooses where its images are stored: `registry: ghcr` (default) or `registry: jfrog`. This works on Kubernetes and
on a VM. JFrog is offered only after the company's JFrog is written in `platform/standards/company.yaml`.

| | GHCR | JFrog |
|---|---|---|
| Image name | `ghcr.io/adaptive-idp/<project>-<service>` | `<company>.jfrog.io/docker-local/<project>-<service>` |
| How the build signs in | GitHub's own token | a JFrog token for a few minutes; no password is stored in GitHub |
| How the cluster or VM signs in | classic token | a JFrog user that may only read |

**Set up once** (needs a JFrog account; `Administration` in JFrog has all of these pages)

1. **JFrog:** create a *local* repository of type Docker with the key `docker-local`.
2. **JFrog:** create a group `idp-build` that may read and deploy to `docker-local`, and a user `idp-reader` that may only
   read it. Create an access token for `idp-reader`.
3. **JFrog, General Management -> Manage Integrations -> New Integration -> OpenID Connect:** provider name `github`,
   provider type GitHub, organization `Adaptive-idp`. Then add an identity mapping: token scope *Group* `idp-build`,
   expiration 10 minutes, and these claims, so that only the branch `main` of your repositories can publish:
   ```json
   { "repository": "Adaptive-idp/*", "ref": "refs/heads/main" }
   ```
4. **Laptop:** in `platform/standards/company.yaml`, remove the `#` before `jfrog:` and write your own address. Commit and push.
5. **Laptop, then server, for Kubernetes:** type `idp-reader` and its token. Repeat it when a team is added.
   ```bash
   cd ~/projects/IDP && scp scripts/server/add-jfrog-login.sh <user>@<server>:~/idp/
   ```
   ```bash
   bash ~/idp/add-jfrog-login.sh <company>.jfrog.io
   ```
6. **Server, for the VM:** type the same user and token.
   ```bash
   DOCKER_CONFIG=~/idp-vm/docker docker login <company>.jfrog.io
   ```

**Move a project to JFrog**

1. **Laptop:** change the option, then create the files again.
   ```bash
   cd ~/projects && sed -i 's/registry: ghcr/registry: jfrog/' billing/idp.yaml && ./IDP/scripts/idp.sh render billing && ./IDP/scripts/idp.sh check billing
   ```
2. Commit, push, wait for `idp-build` and the card *Approval*. The old version keeps running until then.

**Limits**

- Not tested with a real JFrog account yet. The created files and the scripts are tested.
- Every project can write to the whole of `docker-local`, so one team could replace an image of another. A company should use
  one JFrog repository per team.

## Service discovery with Consul (A2)
With `discovery: consul`, a service calls another one by its name, and Consul knows which copies are ready.
It is for microservices on Kubernetes. The default is `none`: then use the address of the Kubernetes Service.

```java
@RestController
public class CallPayments {
  private final RestClient services; // created by the IDP, in ServiceClient.java

  public CallPayments(RestClient services) {
    this.services = services;
  }

  @GetMapping("/call-payments")
  public String call() {
    return services.get().uri("http://online-orders-payments/").retrieve().body(String.class);
  }
}
```

- The name is always `<project>-<service>`, without a port.
- The platform copies the services from Kubernetes to Consul. Applications may only read, so a team cannot publish itself
  under the name of another. `idp.sh check` refuses it too.
- Tests and a laptop need no Consul: it is switched on only in the cluster.
- A copy that stops keeps answering for 15 more seconds, until every caller knows. So an update interrupts nobody.

**Set up once**

1. **Laptop:** push the `IDP` repository and wait about 5 minutes: Argo CD installs `idp-consul`.
2. **Server:** `consul-server-0` and `consul-sync-catalog-...` must be `1/1 Running`. They need about 200 MB of memory.
   ```bash
   kubectl get pods -n consul
   ```

**Let `orders` call `payments` in `online-orders`**

1. **Laptop:** switch it on and create the files.
   ```bash
   cd ~/projects/online-orders && git pull && sed -i 's/database: postgres }/database: postgres, discovery: consul }/' idp.yaml
   ```
   ```bash
   cd ~/projects && ./IDP/scripts/idp.sh render online-orders && ./IDP/scripts/idp.sh check online-orders
   ```
2. **Laptop:** save the example above as `CallPayments.java` in
   `services/orders/src/main/java/com/example/onlineorders/orders/`. Start the file with these lines:
   ```java
   package com.example.onlineorders.orders;

   import org.springframework.web.bind.annotation.GetMapping;
   import org.springframework.web.bind.annotation.RestController;
   import org.springframework.web.client.RestClient;
   ```
3. Commit, push, wait for `idp-build` and the card *Approval*.
4. **Server:** the answer must come from `online-orders-payments`.
   ```bash
   kubectl exec -n team-orders deploy/online-orders-orders -- wget -qO- http://127.0.0.1:8080/call-payments
   ```
5. **Laptop:** open the tunnel. http://localhost:18500 shows both services with a green check.

**Limits**

- One Consul server, because the cluster has one node. While it is down, new calls between services can fail; the services
  themselves keep running. A company should run three.
- Connections to Consul are not encrypted inside the cluster.
- Everything in the cluster can read the names and addresses of the services.
- Consul has the Business Source License: free to use inside a company, but not to sell as a service.

## Change a project by hand
The form *Change project* does the same. By hand, you can also remove a service or a database.

1. **Laptop:** on a new branch of the project, change `idp.yaml` or `score/`. Then update the files and check them.
   ```bash
   cd ~/projects && ./IDP/scripts/idp.sh render online-orders && ./IDP/scripts/idp.sh check online-orders
   ```
2. **Laptop:** after a new database, create its password.
   ```bash
   cd ~/projects && ./IDP/scripts/idp.sh secrets online-orders
   ```
3. **GitHub:** open a pull request, wait until `idp-build` is green, and merge it. The approval gate does the rest.

## Troubleshooting
| Symptom | Look at |
|---|---|
| `team-projects` shows *authentication required* | the fine-grained token, step 6 of the setup |
| `idp-build`: *denied* in *Publish the image* | the log says *Mounted from github/...*: run `idp.sh render` with the newest platform and push; otherwise **Package creation** in step 1 of the setup |
| `CreateContainerConfigError` | the password was not decrypted: `kubectl get sealedsecrets -n team-orders` shows the reason |
| `ImagePullBackOff` | the classic token; is the package in the organization? With JFrog: run `add-jfrog-login.sh` again |
| `jfrog` *is not offered* | `platform/standards/company.yaml` has no `jfrog:` line |
| `idp-build` fails in *Get a short-lived JFrog token* | the provider name, organization or claims in JFrog, step 3 of its setup |
| Pods are missing, `exceeded quota` in `kubectl get events -n team-orders` | step 5 of the setup |
| `golden path ... is now version ...` | change the version in `idp.yaml`, then `idp.sh render` |
| Form: *is not a member of* | the team of the user in `catalog/org/users.yaml` |
| Node.js build: *npm ci* says that the files *are not in sync* | run `npm install` in the folder of the service, and commit `package-lock.json` too |
| *Update projects* does not open, or has no steps | your user is not in `platform-team` (`catalog/org/users.yaml`) |
| *Update projects*: a project is *Up to date*, but you expected a change | its `idp.yaml` has an own value in `settings`, or the change is not on `main` yet |
| Card *Approval*: *the platform has a newer version* | merge the pull request *Platform update*, or ask the platform team for one |
| Pull request *Platform update* fails: *release version 25 not supported* | an edited Dockerfile still has the old Java: add the change from the text of the pull request |
| *Add existing project*: *There is no repository ... that you may write to* | the name is wrong, or your GitHub user has no write access |
| Build of an existing project: *... is missing* | add the lines from the text of the pull request to `pom.xml` |
| Build of an existing project: *Scan the image* fails | an old library has a critical problem: update Spring Boot first |
| Build of an existing project: tests need a database | use a database in memory (H2) for tests, or Testcontainers with `disabledWithoutDocker` |
| Form: *Create the GitHub repository* fails | the name already exists in the organization, or `GITHUB_TOKEN` of the portal has expired |
| `project-...` in Argo CD: *ServiceMonitor is not permitted* | `team-permissions` must be `Synced`; it follows the `IDP` repository |
| Change project: *already has an open change* | merge or close that pull request first |
| Change project: *is now version* | the project has an older golden path: see *Change a project by hand* |
| Change project: *GitHub answered 403* | `GITHUB_TOKEN` of the portal needs the scopes `repo` and `workflow` |
| Card *Approval*: *No result yet* | a new project needs up to 2 minutes; is there a file for it in `idp-projects`? Errors of the gate: `kubectl logs -n idp deploy/portal --tail=500 \| grep approval-gate` |
| Card *Approval*: *GitHub answered 401* or *403* in the log | `GITHUB_TOKEN` of the portal has expired or may not write to `idp-projects` |
| Tab *Kubernetes*: *no resources*, but approved | Argo CD needs a few minutes; then look at the application `project-<name>` in Argo CD |
| Tab *Kubernetes*: *403* or *Forbidden* | the application `idp-portal` in Argo CD must be `Synced`: it creates the service account |
| VM log: *approvedCommit is not valid* | normal for a new project until its first build is approved |
| `approve`: *images are older than the code* | `idp-build` is still running or failed: open **Actions** of the project |
| `/call-payments` answers *500* or *503* | the log of `orders`; is the called service in http://localhost:18500, and is it green? |
| VM: nothing happens, or the old version still runs | `tail -30 ~/idp-vm/deploy.log`; to try the same commit again: `rm ~/idp-vm/projects/<name>/failed` |
| VM: *port is already allocated* | another program uses the port: change `port` in `score/app.yaml` |
| `approve`: *has not passed* | wait until the whole `idp-build` run is green, then try again |
