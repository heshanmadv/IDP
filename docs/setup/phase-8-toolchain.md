# Phase 8 - Developer toolchain on service pages

## 8.1 GitHub Actions (done)
Package `@backstage-community/plugin-github-actions` (v1.7, new frontend system) is installed in `portal/packages/app`.
Because `app.packages: all` is set, the app discovers it automatically; no change in `App.tsx`.

It adds to a component page:
- a **GitHub Actions** tab: workflow runs, status, re-run
- cards (overview): latest workflow run, recent runs, latest runs on a branch

### How it finds the repo
The component needs the annotation:
```yaml
metadata:
  annotations:
    github.com/project-slug: Adaptive-idp/hello-service
```
Services made from the Node.js template get it automatically. The platform repo entities use `heshanmadv/IDP`.

### Authentication
The plugin calls the GitHub API **as the signed-in user** (OAuth token, scope `repo`):
- signing in with **GitHub** is required; as **Guest** the tab asks you to sign in
- the first time, GitHub shows a consent pop-up for the extra scope
- Organizations with *OAuth App access restrictions* (default for new orgs) must approve the OAuth App:
  GitHub -> Organization -> Settings -> Third-party access -> OAuth App policy -> approve **IDP Portal (local)**

## 8.2 Kubernetes (later)
`@backstage/plugin-kubernetes` and the backend plugin are already installed. They need a cluster and the annotation
`backstage.io/kubernetes-id`; set up in **Phase 10** together with the local cluster.

## 8.3 Optional next
Tech Radar, ArgoCD, Grafana links, PagerDuty, Scorecards/Tech Insights (Phase 13).

## Verify
1. Restart the portal (a new package needs a restart).
2. Sign in with **GitHub**; open `hello-service` (Catalog -> Components).
3. A **GitHub Actions** tab exists; it lists the `CI` run (success). Overview shows workflow cards.
4. As Guest the tab asks to sign in (expected).
