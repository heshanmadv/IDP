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
| `catalog/apis/orders-api.openapi.yaml` | OpenAPI spec pulled into the API entity with `$text` |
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
2. Kind **Component**: `idp-portal`, `orders-service`, `payments-service`, `shop-frontend` (+ `example-website`).
3. Open `orders-service` → **Dependencies** tab / graph; **APIs** tab shows `orders-api`.
4. APIs → `orders-api` → **Definition**: rendered OpenAPI with consumers (`payments-service`, `shop-frontend`).
5. Catalog Graph on system `online-shop`: owner → system → components → API/resource.
6. Catalog → **Owned** filter lists entities owned by your teams.
7. Group `engineering` → hierarchy with the three child teams.

## Next (GitHub discovery)
Needs the name of your GitHub organization (`catalog.providers.github`) and the
`@backstage/plugin-catalog-backend-module-github` package; every repo with a root
`catalog-info.yaml` is then imported automatically.
