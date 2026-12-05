# Portal UI modernization plan

> Status: **in progress** on branch `ui_modernize`. Phases 1-5 are built and the
> Phase 6 checks are done; the merge and deploy are not. The review in section 2
> describes the UI before this work.
> Written against Backstage 1.57, new frontend system.
> Defaults chosen: indigo accent, product name "IDP Portal".

## 1. What this review is based on

The running portal at `localhost:7007` was reviewed on screen, signed in, on 2026-12-04,
together with the source code and config.

| Coverage | Pages |
|---|---|
| Seen, dark mode, desktop width | Sign-in, Home, Catalog, entity pages (`idp-portal`, `orders-service`, `orders-api`, `platform-team`), Create (all tabs and the template form), APIs, Catalog Graph, Docs, one docs page, Search, Register component, Notifications, Visualizer, Settings (all tabs) |
| Seen, light mode | Home, `idp-portal` entity page, Create |
| Seen, phone width | Home, Catalog |
| **Not seen** | System, domain, resource and user entity pages; template review and run screens; docs sub-pages; tablet width; most pages in light mode and phone width |

## 2. Why it looks dated and untidy

| # | Problem | Where |
|---|---|---|
| 1 | **Home grid is broken:** cards are staggered like stairs, with large gaps | Home |
| 2 | Home "Toolkit" has its own scrollbar, a fifth icon wraps to a second row, "Documentation" splits as "Documentati / on" | Home |
| 3 | Home is a wall of bullet text with a developer note ("How to edit this card") and a source path | Home |
| 4 | No custom theme: stock Backstage greys and blue, flat low-contrast cards | All pages |
| 5 | The logo is the Backstage wordmark | Sidebar |
| 6 | Sidebar is ungrouped, "Register Existing Component" is cut off, developer tools (Visualizer) sit beside daily tools | Sidebar |
| 7 | Entity pages stack up to four mostly empty tables, pushing useful content down | Entity pages |
| 8 | Tables wrap names mid-word and truncate descriptions | Catalog, APIs |
| 9 | `orders-service` TechDocs tab shows a "Missing Annotation" error with YAML | Entity page |
| 10 | Catalog Graph opens as an empty canvas (no nodes drawn) | Catalog Graph |
| 11 | GitHub avatars are blocked by the content security policy, so letters show instead | Browser console |
| 12 | Phone width: table title is cut off and the table scrolls sideways | Catalog |
| 13 | A test component, `hello-service` (description "anything"), is in the catalog | Catalog, Docs |
| 14 | Sign-in is one small card top-left under the old green wave banner | Sign-in |
| 15 | Two product names: "IDP Portal" and "Heshan IDP" | Titles, filters |
| 16 | Browser metadata still says "Backstage" (from code) | `public/index.html`, `manifest.json` |

What already works reasonably: Search results, the API definition page, the GitHub
Actions tab and the docs reading page. They need the theme, not a redesign.

## 3. Approach

Restyle and re-lay-out Backstage through its extension points. Do **not** replace the
frontend with a hand-written React app: that would mean rebuilding catalog, scaffolder,
docs and search screens, and keeping them working across upgrades.

Backstage 1.57 draws screens with two UI kits (Material UI and Backstage UI), so one
set of design tokens must feed both, or pages will not match each other.

### Design direction (proposed)

| Token | Light | Dark |
|---|---|---|
| App background | `#F8FAFC` | `#0B1120` |
| Card surface | `#FFFFFF` | `#111827` |
| Border | `#E2E8F0` | `#1F2937` |
| Main text | `#0F172A` | `#F1F5F9` |
| Secondary text | `#475569` | `#94A3B8` |
| Accent (buttons, links) | `#4F46E5` | `#818CF8` |

- **Font:** Inter, bundled with the app (no external font request).
- **Shape:** 10 px card radius, 1 px borders instead of heavy shadows.
- **Spacing:** 8 px grid.
- **Headers:** inner pages are already flat; give them a clear title size and subtitle,
  and remove the wave banner on sign-in and template cards.
- **Sidebar:** calm dark slate, clear active-item highlight.
- **Buttons:** sentence case, not ALL CAPS.

## 4. Phases

Effort figures are rough estimates in working days. Each phase is one commit or a few.

### Phase 0 - See everything (0.5 day)
- Run `scripts/dev.sh` (stop the SSH tunnel first, both use port 7007), sign in, take
  "before" screenshots.
- Work on branch `ui_modernize`: only a push to `main` builds and deploys the portal.
- **Done when:** before-screenshots are taken and the branch runs locally.

### Phase 1 - Theme and design tokens (1.5 days) - biggest visible change
- New `packages/app/src/theme/`: `tokens.ts` (single source), `themes.tsx`
  (`createUnifiedTheme`), `bui.css` (the `--bui-*` variables).
- Register light and dark with `ThemeBlueprint` (`@backstage/plugin-app-react`) and
  disable the two built-in themes.
- Override cards, tables, buttons, chips, inputs, page headers and sidebar.
- **Done when:** every page uses the new colors and font in both modes.

### Phase 2 - Brand identity (0.5 day)
- Pick one product name and use it for `app.title` and `organization.name`.
- New logo (full and icon, SVG), favicons, `manifest.json`, meta description.
- **Done when:** no "Backstage" branding is visible in the sidebar or browser tab.

### Phase 3 - Sidebar and sign-in (1 day)
- Sidebar groups: **Overview** (Home, Search), **Build** (Catalog, Create, Docs, APIs),
  then Notifications and Settings at the bottom.
- Remove "Register Existing Component" from the sidebar (Create already has the button)
  and hide Visualizer for normal use.
- Custom sign-in page: centered card, logo, one-line product statement, GitHub button
  (Guest only in development, as today).
- **Done when:** both look right at 1440 px, 1024 px and phone width.

### Phase 4 - Home page (1.5 days)
Replace the draggable grid defaults with a fixed layout (`HomePageLayoutBlueprint`):

1. Greeting and large search bar.
2. Three or four action cards: Create a service, Browse catalog, Read docs, GitHub.
3. Two columns: "My team's services" and "Recently visited / Starred".
4. A short "Getting started" strip. Remove the developer note.

A fixed layout also stops a layout saved earlier by a user from hiding the new design.
- **Done when:** no overlapping or uneven widgets, and the main actions show without scrolling.

### Phase 5 - Inner pages (2.5 days)
- **Catalog:** table density, no mid-word wrapping, filter panel, colored lifecycle and
  type chips, usable phone layout.
- **Entity page:** consistent card order with `EntityContentLayoutBlueprint`
  (About, links and CI first; relations graph below); hide empty relation tables.
- **Fixes:** the `orders-service` docs error, the empty Catalog Graph page, and GitHub
  avatars (allow only `avatars.githubusercontent.com` in `backend.csp` `img-src`).
- **Create:** template cards and the multi-step form.
- **Docs and Search:** readable line width, clear result cards.
- **Data:** add `title` and descriptions to catalog entities; drop the
  `examples/` entries from local config.
- **Done when:** each page matches the tokens and has an "after" screenshot.

**As built** (differs from the list above where noted):

- Entity card order, hidden empty tables, hidden TechDocs/APIs tabs and the Catalog Graph
  starting points are settings in `portal/app-config.yaml`, not a custom layout.
- The catalog columns are the one page override (`packages/app/src/modules/catalog/`).
  A phone shows Name and Owner. Lifecycle is a colored label; type stays plain text.
- Create got boxed inputs, Docs got the Inter font; Search needed no change.
- "After" screenshots are not saved.

### Phase 6 - Quality and release (0.5 day)
- Text contrast at least 4.5:1 in both modes; visible keyboard focus.
- Empty, loading and error states checked.
- `yarn tsc`, `yarn lint:all`, `yarn test:all`, end-to-end test.
- Merge, let the image build and Argo CD deploy, check the live portal.
- **Done when:** the deployed portal shows the new UI.

**As checked** (merge and deploy still to do):

- `tsc`, lint, unit tests, format check and `build:backend` pass.
- Contrast: all text color pairs in `tokens.ts` pass 4.5:1. On screen, in both modes,
  fixed the Swagger method badges, the theme switch in Settings, the selected search
  filter and the relation graph node colors. Card borders are decorative and stay faint.
- Found and fixed: Backstage does not render CssBaseline, so rules under
  `MuiCssBaseline` never applied (including the Phase 5 docs font). Page-wide CSS is
  now in `theme/globalCss.ts`.
- Keyboard focus is visible on the pages tried (Home and an entity page). The
  missing-entity, 404, no-results and empty-notifications pages render in the theme.
- The end-to-end test was **not run**: it needs Google Chrome in WSL. Its selectors
  were checked by hand.
- Known gaps: at about 800 px wide the entity page tables cut their columns short;
  the 404 page's support link is Backstage's default (`app.support` is not set);
  phone width was not rechecked in this phase.

**Total: about 8 working days.** Phases 1-2 (about 2 days) give most of the visual gain,
so stop there if time is short.

## 5. Risks

| Risk | Response |
|---|---|
| Some blueprints are `alpha` and can change on upgrade | Keep overrides in a few modules; upgrade deliberately |
| Heavy CSS overrides break on upgrade | Prefer theme tokens over class-name selectors |
| UI work delays the adaptive golden paths, the main goal | Time-box it; the theme also applies to the future adaptive project form |
| 7.6 GB RAM makes the dev server slow | Close heavy apps; run only Postgres in Docker |

## 6. Decisions needed

1. Product name and logo idea.
2. Accent color: indigo (proposed), teal, or your own.
3. Scope: all phases, or Phases 1-2 first.
4. `hello-service`: keep it, or remove its test repository (your action on GitHub).
