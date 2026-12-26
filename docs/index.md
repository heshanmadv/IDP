# IDP - Internal Developer Platform

Welcome. This is the documentation of our internal developer platform, built on
[Backstage](https://backstage.io). It is written as Markdown in the `docs/` folder of the
`IDP` repository and shown here by **TechDocs**.

## What the portal does today

| Capability | Where |
|---|---|
| Software catalog (domains, systems, components, APIs, resources, teams) | **Catalog** |
| Sign in with GitHub | Sign-in page |
| Create a Java or Node.js project (code, build, deployment, monitoring, docs) | **Create** -> *New project* |
| Add an existing Spring Boot project | **Create** -> *Add existing project* |
| Change a project with a pull request | **Create** -> *Change project* |
| Update all projects after a rule change (platform team) | **Create** -> *Update projects* |
| Documentation next to the code | **Docs** (this page) |

## Where to start

- New to the project? Read the [master plan](PLAN.md).
- What comes next? See the [adaptive golden path design](design/adaptive-idp.md).
- Setting up a machine? Follow [Phase 0](setup/phase-0-wsl2.md).
- Adding services or teams? See [Phase 4 - Software catalog](setup/phase-4-catalog.md).
- Creating a new service? See [Phase 5 - Templates](setup/phase-5-templates.md).

## How to change these docs

1. Edit or add a `.md` file in `docs/`.
2. Add it to `nav` in `mkdocs.yml` (repo root).
3. Commit and push. The portal rebuilds the docs when it next checks for changes.
