# Phase 7 - Search, Home page, Permissions

## Search
Already active from the Backstage scaffold; no code change needed:
- engine `@backstage/plugin-search-backend-module-pg` (PostgreSQL, table `documents` in `backstage_plugin_search`)
- collators for the **catalog** and **TechDocs** (docs are indexed after they are built once)
- UI: sidebar search icon (modal) and the search bar on the Home page

## Home page (`portal/packages/app/src/modules/home/`)
- Home is now the landing page `/`; the catalog is at `/catalog`.
- Fixed layout (`HomeLayout.tsx`): greeting, search bar, quick actions (Create, Catalog, Docs, GitHub org), your team's software, recently visited, starred entities, short tips.
- A user who owns nothing (for example Guest) sees the catalog's components instead.
- Visit tracking enabled (`api:home/visits`, `app-root-element:home/visit-listener`).
- Edit text and links in `HomeLayout.tsx`.

## Permissions
The allow-all policy is replaced by our own: `portal/packages/backend/src/permissionPolicy.ts` (registered in `index.ts`). `permission.enabled: true` was already set.

| # | Rule | Effect |
|---|---|---|
| 1 | No signed-in user | DENY |
| 2 | Member of group `platform-team` | ALLOW everything |
| 3 | Delete/unregister a catalog entity | ALLOW only if the user (or one of their groups) **owns** the entity |
| 4 | Read parameters/steps of a template tagged `infra` | DENY for non-admins (the template becomes unusable for them) |
| 5 | Direct requests to the cluster (logs and events in the tab *Kubernetes*) | DENY for non-admins, because they would show every team |
| 6 | Everything else | ALLOW (open baseline) |

Notes
- Membership comes from the catalog (`catalog/org/users.yaml`: `memberOf`). `heshanmadv` is in `platform-team`, so you are an admin; sign in as **Guest** to see the restricted behaviour.
- Rule 4 has no effect until a template has the tag `infra` (e.g. the Terraform templates planned later).
- Unit tests: `permissionPolicy.test.ts` (6 tests), run with `yarn test permissionPolicy` in `portal/packages/backend`.
- Groups are matched by reference `group:default/platform-team`; renaming the group requires changing `PLATFORM_ADMIN_GROUP`.

## Verify
1. Home `/` shows the greeting, search bar, four quick actions, the software list and the recently visited/starred cards.
2. Search: type `orders` -> `orders-service`, `orders-api`, `orders-db`; type a word from the docs (e.g. `inotify`) -> a docs hit (after `idp-docs` docs were opened once).
3. Signed in as `heshanmadv` (admin): *Unregister entity* is available on any component.
4. Signed in as **Guest**: open `orders-service` -> menu (three dots) -> *Unregister entity* is disabled/greyed (Guest owns nothing).
5. Optional: add `infra` to the `tags` of a template; as Guest it no longer works.
