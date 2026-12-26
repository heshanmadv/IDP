# help-desk

Questions of customers

Created from the golden path **Node.js microservices on Kubernetes**. Owner: `team-orders`.

## Run the tests

```bash
npm ci --prefix services/<name> && npm test --prefix services/<name>
```

## Which files are mine?

| Files | Who changes them |
|---|---|
| `services/*/src` except `idp.js`, `services/*/test`, `services/*/package.json`, `docs`, `deploy/k8s/extra` | Your team |
| `idp.yaml`, `score/` | Your team: this is where you say what the project needs |
| `services/*/src/idp.js`, `Dockerfile`, `deploy/k8s/base/*.yaml` | The IDP creates them. You may edit them; updates then keep your version. |
| `.github/workflows/idp-build.yaml`, `kustomization.yaml` in `base` and `env`, `deploy/k8s/monitoring`, `deploy/k8s/database` | Only the IDP. A changed file stops the deployment. |
| `deploy/k8s/images`, `idp.lock` | Written automatically |
