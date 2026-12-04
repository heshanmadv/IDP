# Adaptive golden paths - design (draft for review)

> Status: **proposal**, nothing here is implemented yet. It replaces the old Phase 14.

## 1. Problem
Teams share a language but not a deployment shape. Two Spring Boot projects can differ in architecture
(monolith / microservices), target (Kubernetes / VM or EC2), service discovery (Consul / none) and
monitoring (on / off). One fixed template per combination does not scale: 4 yes/no choices already mean
16 templates. Today developers copy files from an older project to find "the company way".

## 2. Idea
A project **declares what it needs**. The platform composes small modules, applies company standards and
generates the delivery files. Same input, same output.

```
idp.yaml (intent) + standards (rules) + modules (building blocks)
        -> renderer (deterministic) -> Dockerfile, CI, deploy files, dashboards, catalog entry
        -> Git -> CI -> Argo CD / VM deploy
```

## 3. The project descriptor
```yaml
apiVersion: idp/v1
kind: Project
metadata: { name: order-service, owner: team-orders, system: online-shop }
build:    { language: java, framework: spring-boot, javaVersion: 21, tool: maven }
architecture: microservices        # or monolith
services:
  - { name: orders, port: 8080 }
  - { name: payments, port: 8081 }
runtime:  { target: kubernetes }   # or vm
capabilities:
  discovery: consul                # or none
  database: postgres               # or none
  monitoring: true
environments: [dev, prod]
```
The second team's monolith is the same file with `architecture: monolith`, `target: vm`,
`discovery: none`, `monitoring: false`.

## 4. Parts
| Part | What it is | Where |
|---|---|---|
| Schema | JSON Schema for `idp.yaml`; rejects bad input early | `platform/schema/` |
| Modules | one capability each: templates + `module.yaml` (applies when, requires, conflicts, version) | `platform/modules/` |
| Standards | company rules: defaults, required items, allowed values | `platform/standards/` |
| Renderer | CLI: validate -> apply standards -> select modules -> render | `platform/renderer/` (TypeScript) |
| Lock file | `idp.lock` in the project: module versions and file hashes | generated |

First modules: `spring-boot` (base), `target-kubernetes`, `target-vm`, `consul`, `postgres`, `monitoring`.

Example standards:
```yaml
defaults: { capabilities: { monitoring: true } }
allowed:  { build.javaVersion: [17, 21], runtime.target: [kubernetes, vm] }
rules:
  - when: { environment: prod }
    require: { replicas: ">=2", healthChecks: true, resourceLimits: true }
```

## 5. Flows
| Flow | What happens |
|---|---|
| New project | Backstage form -> writes `idp.yaml` -> renderer -> new repo -> registered and deployed |
| Existing project | add `idp.yaml` (suggested from the repo) -> pull request with the generated files |
| Standard changes | re-render affected projects -> pull request per project |
| Team needs something special | overlay folder that the renderer never overwrites; repeated overlays become modules |

**Updates without destroying work:** a generated file whose hash still matches `idp.lock` is replaced.
A file the team edited is never overwritten; the pull request shows the difference instead.

## 6. Build or reuse
| Option | Use it for | Limit |
|---|---|---|
| Backstage scaffolder alone | forms, creating repos | creation only; branching logic grows quickly; no updates |
| Score (score.dev, used in the paper) | describing a container workload | does not cover our build, standards or VM deploy; to evaluate for the Kubernetes module |
| Copier | updating generated projects | template-centred; module composition and rules are still ours |
| Kratix / Humanitec | full platform orchestration | much heavier to run and learn |

**Proposal:** build a small renderer of our own, usable without Backstage (so CI can run it and tests can
cover it). Borrow the ideas: workload description from Score, update behaviour from Copier.

## 7. Relation to the paper
Preprint [10.20944/preprints202608.0465.v1](https://doi.org/10.20944/preprints202608.0465.v1), not peer-reviewed.

| From the paper | In this design |
|---|---|
| declarative workload specification | `idp.yaml` |
| rule-based, deterministic orchestrator | renderer + standards |
| golden paths as versioned artifacts | modules and standards in Git |
| AI suggests, never executes | later: propose `idp.yaml` from an existing repo; a person approves |
| not covered | onboarding existing projects and safe updates (our own contribution) |

## 8. Milestones
| # | Deliverable | Done when |
|---|---|---|
| A1 | schema, renderer, `spring-boot` + `target-kubernetes` | one command renders a project that builds and runs on our cluster |
| A2 | `postgres`, `consul`, `monitoring`, `target-vm` | the two example projects render from two descriptors |
| A3 | Backstage template + custom action; Argo CD picks up new repos; Kubernetes tab | *Create* ends with a running service |
| A4 | adopt an existing repository | pull request opened on a real older project |
| A5 | standards update pull requests | one rule change updates both examples |
| A6 | AI assistant for `idp.yaml` | suggestion reviewed and accepted by a person |

Testing: for each supported combination, compare rendered files with stored expected files, and check
that they are valid (build, manifest and Terraform validation).

Measures worth recording: time from request to running service, files written by hand, combinations
covered, share of generated files that teams had to edit.

## 9. Removed or postponed
FinOps and approvals plugins, Tech Radar, PagerDuty, Slack, scorecards. Kyverno comes back when standards
must be enforced inside the cluster too.

## 10. Open decisions
1. Is Java Spring Boot with Maven the first language (proposed)? Is Gradle needed?
2. `vm` target: there is no AWS account in this lab. Proposed: Docker Compose on a VM-like host first,
   EC2 with Terraform when an account exists.
3. Should generated files live in the application repo (proposed) or in a separate deployment repo?
4. Which real older project can serve as the adoption test?
