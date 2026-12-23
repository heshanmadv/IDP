# Phase 3 — GitHub sign-in and integration

## What the code does
- **Backend** (`portal/packages/backend/src/index.ts`): enables `plugin-auth-backend-module-github-provider`.
- **Config** (`portal/app-config.yaml`): `auth.providers.github.development` reads `AUTH_GITHUB_CLIENT_ID` / `AUTH_GITHUB_CLIENT_SECRET`; the resolver `usernameMatchingUserEntityName` maps GitHub login -> catalog `User` with the **same name**.
- **Frontend** (`portal/packages/app/src/modules/signIn/`): sign-in page offering *GitHub* (and *Guest*, dev only: `portal/app-config.development.yaml`, loaded by `scripts/dev.sh`).
- **Catalog** (`catalog/org/`): `User heshanmadv` in `Group platform-team`, registered via `catalog.locations`.
- **Token**: `integrations.github.token: ${GITHUB_TOKEN}` (already in app-config) — used to read repos and, in Phase 5, create them.
- `scripts/dev.sh` refuses to start while the three GitHub values in `.env` are empty.

## Manual steps
1. GitHub → Settings → Developer settings → OAuth Apps → **New OAuth App**
   - Application name: `IDP Portal (local)`
   - Homepage URL: `http://localhost:3000`
   - Authorization callback URL: `http://localhost:7007/api/auth/github/handler/frame`
2. Register, then **Generate a new client secret** (shown once).
3. Put the Client ID, Client Secret and your classic PAT into `.env` (never commit, never paste in chat).
4. If your GitHub username is not `heshanmadv`, rename `metadata.name` in `catalog/org/users.yaml`.
5. `./scripts/dev.sh`, open http://localhost:3000, choose **GitHub**.
