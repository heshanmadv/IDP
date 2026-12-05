# Phase 4 — Software Catalog

## Model
```
Group engineering
 ├─ platform-team ── owns ─► Domain platform ─► System idp ─► Component idp-portal ─► Resource idp-database
 ├─ team-orders ──── owns ─► Domain commerce ─► System online-shop ─► orders-service (provides orders-api, depends on orders-db)
 └─ team-payments ── owns ─►                                        ├─ payments-service (consumes orders-api)
                                                                    └─ shop-frontend (consumes orders-api)
User heshanmadv ∈ platform-team, team-orders
```

## Files
| Path | Content |
|---|---|
| `catalog/all.yaml` | Root `Location`; targets are relative to the file |
| `catalog/org/` | Groups and Users (registered separately in app-config with `allow: [Group]` / `allow: [User]`) |
| `catalog/domains/`, `systems/`, `components/`, `apis/`, `resources/` | One file per kind (several entities per file separated by `---`) |
| `catalog/apis/orders-api.yaml` | API entity with the OpenAPI spec **inline** (`$text: ./file` fails for local `file` locations: "could not form a URL"; it works once the catalog is read from GitHub via `url` locations) |
| `portal/catalog-info.yaml` | The portal registers itself (`idp-portal`, `idp-database`) |

`portal/app-config.yaml` → `catalog.locations` registers `catalog/all.yaml` and `portal/catalog-info.yaml`; `catalog.rules` now also allows `Domain`.
The `components/` entries are **sample data** (labelled `sample`). Real services will live in their own repos (Phase 5 templates create their `catalog-info.yaml`).

## Rules worth knowing
- `owner` must be a Group/User that exists, otherwise the entity shows a relation error.
- User/Group entities are only accepted from locations that explicitly allow them (security: a random repo must not be able to create users).
- Changing `catalog.locations` in app-config needs a portal restart; editing the YAML files themselves is picked up automatically within a minute or so.
- Names: lowercase letters, digits, `-`, `_`, `.` (max 63 chars).

## Verify (browser)
1. Catalog → Kind **Domain**: `platform`, `commerce`. Kind **System**: `idp`, `online-shop`.
2. Kind **Component**: IDP Portal, IDP Documentation, Orders Service, Payments Service, Shop Frontend. The portal shows each entity's `title`; the lowercase names above are still used in YAML, URLs and relations.
3. Open `orders-service` → **Dependencies** tab / graph; **APIs** tab shows `orders-api`.
4. APIs → `orders-api` → **Definition**: rendered OpenAPI with consumers (`payments-service`, `shop-frontend`).
5. Catalog Graph on system `online-shop`: owner → system → components → API/resource.
6. Catalog → **Owned** filter lists entities owned by your teams.
7. Group `engineering` → hierarchy with the three child teams.

## GitHub discovery
- Package `@backstage/plugin-catalog-backend-module-github` (added in `portal/packages/backend`, registered in `src/index.ts`).
- `catalog.providers.github.adaptiveIdp` in `portal/app-config.yaml`: organization `Adaptive-idp`, file `/catalog-info.yaml`, branch `main`, every 10 minutes. Authenticates with `GITHUB_TOKEN` (`integrations.github`).
- Every repo in the org that has a root `catalog-info.yaml` on `main` is imported automatically; deleting the file (or the repo) removes the entities.
- Imported entities obey `catalog.rules` (Component, System, API, Resource, Location, Domain): a repo cannot create Users/Groups.
- Status when added: the org exists, token has access (scopes repo, read:org, workflow…), but the org has **0 repos** yet, so nothing is imported until Phase 5 creates repos (or you push a `catalog-info.yaml` to a repo).

### Quick test (optional)
Create a repo in the org, add a root `catalog-info.yaml` on `main`:
```yaml
apiVersion: backstage.io/v1alpha1
kind: Component
metadata:
  name: hello-discovery
spec:
  type: service
  lifecycle: experimental
  owner: platform-team
```
Restart the portal and wait for the next 10-minute run: `hello-discovery` appears in the catalog.
