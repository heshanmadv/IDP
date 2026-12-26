# << project.name >>

<< project.description >>

Created from the golden path **<< goldenPath.title >>**. Owner: `<< project.owner >>`.

## Run the tests

```bash
<< values['readme.test'] >>
```

## Which files are mine?

| Files | Who changes them |
|---|---|
<% if requirements.target == 'vm' %>
| << values['readme.teamFiles'] >>, `docs` | Your team |
| `idp.yaml`, `score/` | Your team: this is where you say what the project needs |
| << values['readme.sharedFiles'] >> | The IDP creates them. You may edit them; updates then keep your version. |
| `.github/workflows/idp-build.yaml`, `deploy/vm/compose.yaml` | Only the IDP. A changed file stops the deployment. |
| `deploy/vm/version.env`, `idp.lock` | Written automatically |
<% else %>
| << values['readme.teamFiles'] >>, `docs`, `deploy/k8s/extra` | Your team |
| `idp.yaml`, `score/` | Your team: this is where you say what the project needs |
| << values['readme.sharedFiles'] >>, `deploy/k8s/base/*.yaml` | The IDP creates them. You may edit them; updates then keep your version. |
| `.github/workflows/idp-build.yaml`, `kustomization.yaml` in `base` and `env`, `deploy/k8s/monitoring`, `deploy/k8s/database` | Only the IDP. A changed file stops the deployment. |
| `deploy/k8s/images`, `idp.lock` | Written automatically |
<% endif %>
