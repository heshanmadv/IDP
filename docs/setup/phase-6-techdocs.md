# Phase 6 - TechDocs (docs-as-code)

## How TechDocs works here
```
Markdown in repo (docs/ + mkdocs.yml)
      │  entity annotation  backstage.io/techdocs-ref: dir:.
      ▼
portal backend (techdocs.builder: local)
      │  runs the Docker image spotify/techdocs (mkdocs + techdocs-core)
      ▼
static HTML stored on local disk (techdocs.publisher.type: local)
      ▼
Docs tab / Docs page in the portal
```
Configuration already in `portal/app-config.yaml`: `builder: local`, `generator.runIn: docker`, `publisher.type: local`.

## What was added
| File | Purpose |
|---|---|
| `mkdocs.yml` (repo root) | Site name, navigation and the `techdocs-core` plugin |
| `docs/index.md` | Home page of the docs site |
| `catalog-info.yaml` (repo root) | Component `idp-docs` (type `documentation`, owner `platform-team`, system `idp`) with `backstage.io/techdocs-ref: dir:.` |
| `portal/app-config.yaml` | Registers the root `catalog-info.yaml` as a catalog location |

Services created by the Node.js template already contain `mkdocs.yml`, `docs/index.md` and the annotation, so **their** docs work too (read from GitHub with `GITHUB_TOKEN`).

## Notes
- `dir:.` means "mkdocs.yml is in the same folder as the `catalog-info.yaml` that holds the annotation".
- First build downloads the Docker image `spotify/techdocs:v1.2.8` and can take a few minutes. Later builds take seconds.
- Every page must be listed in `nav` (otherwise it is built but not shown in the menu).
- Docs for `hello-service` appear after its docs are built the first time someone opens its **Docs** tab.
- Production note (Phase 12): generate docs in CI and publish to cloud storage instead of building inside the portal.

## Verify
1. Restart the portal; Catalog -> component **idp-docs**; open the **Docs** tab.
2. Menu shows Home, Master plan, Setup guides; links between pages work.
3. **Docs** in the sidebar lists `idp-docs` and `hello-service`.
4. Open `hello-service` -> **Docs** tab.
