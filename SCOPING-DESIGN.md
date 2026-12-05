# Test Impact: scoping by service, branch base and repo (proposal)

Status: proposal, 2026-12-05. Nothing in this document is built yet, except the first row of "What changed already".

## Goal
An issue's panel should only report what that issue changed:
- not regressions that other issues merged into `main`,
- not failures in services the issue did not touch,
- and, when one story spans several repos, each repo's part compared with that repo's own `main`.

## What changed already (3.6.0)
| Before | Now |
|---|---|
| An issue in a project with no runs showed another project's results ("demo data"). | It shows "Nothing linked to this issue yet" and setup steps for its own project key. Each project only ever sees its own data. |

## Flow today
```mermaid
flowchart TD
  A["Push branch ESHOP-1-x"] --> B["CI runs all Playwright tests"]
  B --> C["POST report: project, branch, commit"]
  C --> D["Issue key from branch name"]
  D --> E["Baseline = main runs before the issue's first run"]
  E --> F["Compare every test"]
  F --> G["Panel: introduced by this issue"]
```

Three ways this gives the wrong answer:

| Case | What happens today | Why it is wrong |
|---|---|---|
| ESHOP-2 merges a broken test into `main`; ESHOP-1 then merges `main` into its branch | ESHOP-1's panel says it introduced the failure | The baseline is fixed at ESHOP-1's start, so it never sees `main` moving |
| ESHOP-1 only changes Catalog.API; a Basket test fails because Redis was slow | Shown as introduced by ESHOP-1 | Every test is judged, related or not |
| Story ESHOP-7 has branches in two repos with the same project key | Repo B's tests are compared with repo A's `main`, so they all look "new" | Baselines are per project, not per repo |

## Proposed flow
```mermaid
flowchart TD
  A["Push branch ESHOP-1-x in repo R"] --> B["CI: merge-base and changed files"]
  B --> C["CI runs tests"]
  C --> D["POST report: project, repo, branch, commit, base, changed files"]
  D --> E["Baseline = repo R main run at base commit"]
  D --> F["Map changed files to services"]
  F --> G["Add dependents from map and project refs"]
  G --> H["Tests in scope"]
  E --> I["Compare in-scope tests"]
  H --> I
  I --> J["Panel: introduced by this issue, per repo"]
  H --> K["Panel: outside this change, info only"]
```

### What CI sends (new fields in bold)
| Field | Example | Used for |
|---|---|---|
| project | `ESHOP` | Which Jira project (unchanged) |
| branch, commit | `ESHOP-1-slow-render`, `81f4594` | Issue key and run identity (unchanged) |
| **repo** | `rajeshsatpathy1/eShop` | Separate baselines and panel sections per repo |
| **base** | output of `git merge-base origin/main HEAD` | Pick the right baseline run |
| **changed** | output of `git diff --name-only <base>..HEAD` | Decide which tests are in scope |

All three new fields are optional. Without them the app behaves as today, so old workflows keep working.

## Piece A: baseline at the merge base
The issue's runs are compared with the `main` run of the same repo at the commit the branch is based on. Only that commit's own runs are used (re-runs add evidence): older `main` runs may predate a change another issue merged, and mixing them in would bring the misattribution back. If the base commit was never tested, the old rule applies (runs from before the issue started) and the panel says so. Only the issue's runs on its newest base count; runs from before it last merged `main` are left out and counted in the panel.

Built in 3.7.0 and tested with local posts on 2026-12-05.

| Commit history | Baseline today | Baseline with A |
|---|---|---|
| ESHOP-1 branches from `main@m1` | runs before ESHOP-1 started (m1) | m1 |
| ESHOP-2 merges a regression: `main@m2` | still m1 | still m1 for old ESHOP-1 runs |
| ESHOP-1 merges `main` (m2) into its branch | still m1, so ESHOP-2's regression looks like ESHOP-1's | m2, so the regression is in both and cancels out |

## Piece B: service scope
A small file in each repo, `.test-impact.yml`, says which paths make up a service, which tests cover it, and which runtime links exist that the code graph cannot see.

```yaml
# .test-impact.yml (eShop example)
services:
  catalog:  { paths: [src/Catalog.API/**],  tests: ["e2e/BrowseItemTest*"] }
  basket:   { paths: [src/Basket.API/**],   tests: ["e2e/AddItemTest*", "e2e/RemoveItemTest*"] }
  identity: { paths: [src/Identity.API/**], tests: ["e2e/AddItemTest*", "e2e/RemoveItemTest*"] }
  webapp:
    paths: [src/WebApp/**, src/WebAppComponents/**]
    tests: ["e2e/**"]
    dependsOn: [catalog, basket, ordering, identity]   # HTTP and gRPC calls: invisible to the code graph
everything: [Directory.Packages.props, src/eShop.ServiceDefaults/**, src/EventBus*/**]  # shared code: all tests in scope
```

How a change is scoped:
1. Changed files are matched to services by `paths`.
2. Services that depend on a changed service are added: from `dependsOn`, and for .NET code from `ProjectReference` (the `dotnet-affected` tool computes this).
3. A file listed under `everything`, or a file in no service, puts every test in scope. Unknown files fall back to "judge everything" so nothing is hidden by mistake.
4. The in-scope tests are judged as today (regression, newly flaky, new failing...).
5. Problems in other tests go to an **Outside this change** list: shown as a hint about `main` or the environment, never counted as introduced by this issue.

Example: ESHOP-1 changes only `src/Catalog.API/Apis/CatalogApi.cs`.
- In scope: catalog, plus webapp because it depends on catalog. Tests: the browse tests.
- Outside: the add and remove item tests. A slow-Redis failure there is listed as "outside this change".

## Piece C: one story, several repos
- Each repo's CI uses the same issue key in its branch names (`ESHOP-7-api`, `ESHOP-7-ui`) and sends its own `repo`.
- Baselines are kept per repo.
- The panel shows one section per repo and a combined "introduced by this story" count.

```mermaid
flowchart LR
  S["Story ESHOP-7"] --> R1["Repo api: ESHOP-7-api"]
  S --> R2["Repo web: ESHOP-7-ui"]
  R1 --> B1["vs api main"]
  R2 --> B2["vs web main"]
  B1 --> P["Panel: section per repo, combined count"]
  B2 --> P
```

## Not covered (later)
- **Repo A's change breaks repo B at runtime:** B's tests on `main` fail after A deploys. This needs B's runs to record which versions of A's services they ran against, then a lookup from that version to the issue that built it. Jira's Builds API, the next planned item, stores the issue-to-commit link, so it becomes possible after that.
- **Changes that only go through RabbitMQ events** (Ordering publishes, OrderProcessor and Payment react): only covered if written as `dependsOn` in the map.
- **.NET unit and functional test results:** the per-service tests are not ingested yet. Today only Playwright reports are read.

## Build order
| Step | Change | Size |
|---|---|---|
| 1 | A + C: `repo` and `base` fields, per-repo baselines, merge-base baseline pick, two extra lines in the workflow | small |
| 2 | B for Playwright: read the map in CI, send `changed`; app splits tests into in scope and outside | medium |
| 3 | Ingest JUnit or TRX so .NET tests count per service | larger, optional |
