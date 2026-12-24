# billing

Creates and sends the invoices

Created from the golden path **Java monolith on a VM**. Owner: `team-billing`.

## Run the tests

```bash
mvn verify
```

## Which files are mine?

| Files | Who changes them |
|---|---|
| `services/*/src`, `services/*/pom.xml`, `docs` | Your team |
| `idp.yaml`, `score/` | Your team: this is where you say what the project needs |
| `pom.xml`, `Dockerfile` | The IDP creates them. You may edit them; updates then keep your version. |
| `.github/workflows/idp-build.yaml`, `deploy/vm/compose.yaml` | Only the IDP. A changed file stops the deployment. |
| `deploy/vm/version.env`, `idp.lock` | Written automatically |
