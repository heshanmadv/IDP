# Phase 9 - Containerize the portal

## Result
`docker compose up -d portal` runs the portal in production mode at **http://localhost:7007** together with PostgreSQL, without `yarn start`.

## Files
| File | Purpose |
|---|---|
| `portal/packages/backend/Dockerfile` | Image `idp-portal:local` (Node 24, bundle built on the host). Extended with `mkdocs` + `mkdocs-techdocs-core` in a venv so TechDocs can build docs inside the container. |
| `portal/app-config.compose.yaml` | Container-only overrides: URLs `http://localhost:7007`, catalog locations under `/workspace`, `techdocs.generator.runIn: local`, Guest allowed outside dev mode (**local only**) |
| `docker-compose.yml` | Service `portal` (image, env from `.env`, DB host `postgres`, port `${PORTAL_PORT:-7007}`, health check, repo mounted at `/workspace`) |
| `scripts/build-portal.sh` | `yarn install --immutable` -> `yarn tsc` -> `yarn build:backend` -> `docker compose build portal` |

Config order in the container: `app-config.yaml` -> `app-config.production.yaml` -> `app-config.compose.yaml` (arrays such as `catalog.locations` are replaced, not merged).

## Daily use
```bash
./scripts/build-portal.sh          # after code changes (several minutes)
docker compose up -d portal        # start / recreate
docker compose logs -f portal      # logs
docker compose up -d --force-recreate portal   # REQUIRED after editing mkdocs.yml (see below)
docker compose down                # stop (data stays in the pgdata volume)
```
`./scripts/dev.sh` (hot-reload development) still works. **Run only one of the two**: both use port 7007 and the same database.

## Design decisions
- **Repo mounted read-only at `/workspace`**: catalog files, templates and docs are read from the files you edit; no rebuild needed for catalog/template/docs changes. Exception: `mkdocs.yml` is mounted writable because TechDocs rewrites it in place when building (a fully read-only mount fails with `EROFS`).
- **TechDocs builds with `runIn: local`**: Docker-in-Docker is not possible here.
- **Guest** needs `dangerouslyAllowOutsideDevelopment` because the container runs with `NODE_ENV=production`. The Kubernetes deployment does not load this file (Phase 12).
- **Same database as dev**: no data loss when switching, but never run both at once.
- For real deployments catalog data comes from GitHub (`type: url`) instead of a mounted folder (Phase 12).

## Gotchas
- A single-file bind mount follows the file's inode. Most editors (and tools) replace `mkdocs.yml` with a new file when saving, so the container keeps seeing the old one, and a plain `docker compose restart portal` then **fails** ("error mounting ... /workspace/mkdocs.yml: no such file"). Always run `docker compose up -d --force-recreate portal` after editing `mkdocs.yml`.
- Expected log warnings: `backend.baseUrl is set to a localhost URL` (local run), `kubernetes config is missing` (Phase 10), `events backend not found` (harmless).
- Host build and image must use the same Node major (24), or native modules break.
- First docs view builds the docs (about 30 s); later views are instant.

## Verified
Image 1.0 GB; container `healthy`; `/` and readiness 200; catalog API 401 without auth; catalog loaded from the mount (6 components, 2 domains, 4 groups, 1 template, 1 API, 2 resources, no errors); Guest sign-in; `idp-docs` docs built and rendered inside the container.

## Verify yourself
1. `docker compose ps` -> `portal` and `postgres` both `healthy`.
2. http://localhost:7007 -> sign-in page; **GitHub** sign-in works (same OAuth callback URL as dev).
3. Home, Catalog, Create (template listed), Docs -> `idp-docs`.
