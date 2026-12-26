# Phase 5 — Software Templates (golden paths)

> **Replaced.** Phase 14 removed this template: use *New project* and choose Node.js, see
> [Phase 14](phase-14-golden-paths.md#nodejs-microservices-a3). This page stays as a record of the first version.

## Template: `templates/nodejs-service/`
| Path | Purpose |
|---|---|
| `template.yaml` | The form (name, description, owner, optional system) and the 3 steps |
| `skeleton/` | Files copied into the new repo; `${{ values.x }}` is replaced by the scaffolder (nunjitsu engine) |

Steps in `template.yaml`:
1. `fetch:template` — renders `skeleton/` with the form values.
2. `publish:github` — creates **private** repo `Adaptive-idp/<name>` (branch `main`) and pushes the files (uses `GITHUB_TOKEN`).
3. `catalog:register` — registers `/catalog-info.yaml` of the new repo immediately.

Skeleton content: zero-dependency Node.js HTTP service (`/`, `/health`), tests (`node --test`), `Dockerfile`, `.github/workflows/ci.yaml` (test + docker build), `catalog-info.yaml`, `mkdocs.yml` + `docs/` (TechDocs, Phase 6), README.

Registered in `portal/app-config.yaml` with `rules: allow: [Template]` (Template kind is only accepted from explicitly listed locations).

## Gotchas
- Skeleton files must not contain `${{` unless meant for the scaffolder; GitHub Actions expressions would need escaping.
- Also avoid `{#` and `{%` in skeleton files (template syntax).
- The new repo is registered twice: instantly by `catalog:register`, and later by GitHub discovery (every 10 min). The catalog may log a harmless "already registered" conflict; the entity is shown once.
- Repo names: lowercase letters, digits, dashes (pattern in the form).
- To change the target organization edit `Adaptive-idp` in `template.yaml` (2 places).

## Verified locally (without GitHub)
Template envelope + scaffolder v1beta3 schema valid; skeleton rendered with the scaffolder's own engine (with and without optional system); rendered `catalog-info.yaml` valid; generated project's 3 tests pass and the server answers `/` and `/health`.

## Try it
1. Restart the portal (`./scripts/dev.sh`).
2. **Create** → *Node.js Service* → **Choose**.
3. Name e.g. `hello-service`, description, owner `team-orders`, system `online-shop` → **Review** → **Create**.
4. When all steps are green: open *Repository* (GitHub) and *Open in catalog*.
5. In the repo: **Actions** tab → CI runs green.
