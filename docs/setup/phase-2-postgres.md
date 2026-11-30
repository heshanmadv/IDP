# Phase 2 — PostgreSQL and configuration hygiene

## What changed
| File | Purpose |
|---|---|
| `docker-compose.yml` | PostgreSQL 16 container `idp-postgres`, data in volume `idp-pgdata`, bound to `127.0.0.1:5433` (5433, not 5432, to avoid clashing with a Windows PostgreSQL) |
| `.env.example` | Template of required variables (committed) |
| `.env` | Real values incl. random DB password (**git-ignored**, never commit) |
| `.gitignore` | Ignores `.env`, `*.local.yaml`, `node_modules/` |
| `scripts/dev.sh` | Starts Postgres, loads `.env`, runs `yarn start` in `portal/` |
| `portal/app-config.yaml` | `backend.database` now `pg` using `POSTGRES_*` variables |

## Daily use
```bash
cd ~/projects/IDP
./scripts/dev.sh                 # start DB + portal
docker compose down              # stop DB, KEEP data
docker compose down -v           # stop DB and DELETE data
docker exec idp-postgres psql -U backstage -c '\l'   # list databases
```

## Config layers
- `app-config.yaml` — shared settings (no secrets, values via `${ENV}`)
- `app-config.local.yaml` — personal overrides, auto-loaded, git-ignored
- `app-config.production.yaml` — production overrides (uses the same `POSTGRES_*` names)
