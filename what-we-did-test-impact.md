# What we did: Test Impact for Jira (Codegeist 2026)

## Goal

Build Test Impact, a Forge app that stores CI test results inside Jira, tells flaky tests from real failures, and links them to issues and releases. Deadline: Tue 2026-12-22, 12:00 pm Pacific. The user submits; nothing is submitted on their behalf.

## Flow

Target design. ✅ = built and seen working, 🔶 = designing now, ⬜ = not built.

```mermaid
flowchart TD
  A["⬜ GitHub Actions on branch PLAT-123-fix: Playwright JSON + issue key + commit (today: manual post-report.ps1)"] -->|POST with token| B["✅ Forge web trigger: check token, parse, collapse repeats"]
  B --> C["✅ KVS: run records + per-test stats"]
  C --> D["🔶 Baseline diff per test: main runs vs issue runs"]
  D --> E["⬜ Verdict: regression, newly flaky, fixed, new test"]
  E --> F["✅ Issue panel (now shows stats; add Introduced by this issue)"]
  E -->|still unresolved after merge| G["⬜ Create fix story, one per test, linked to issue"]
  H["⬜ Jira release: fixVersion on issues"] --> I["⬜ Release view: verdicts rolled up per issue"]
  E --> I
  J["⬜ Optional: release tag run + version-released event"] --> K["⬜ Release snapshot = baseline for next release"]
  I --> L["⬜ Rovo agent: what is blocking this release?"]
  K --> I
```

## What we did

| Step | Result | Status |
|---|---|---|
| Rules and market research | No AI policy in rules; judges are admins who test one video journey; gap vs Trunk, BuildPulse, Xray, Zephyr found | done |
| Idea lock and SPEC.md | Test Impact chosen; data model, weekly plan and cut order written | done |
| eShop demo source | Fork cloned, Playwright run, flaky test injected; two real JSON reports saved in `samples/` | done |
| Ingest path | Web trigger with shared-token check, Playwright parser, stats and verdict logic; 201, duplicate, 401, 422 all seen | done |
| Issue panel | Deployed; panel opens from the issue's Apps menu and shows summary, needs-attention table, recent runs | done |
| Count mismatch fix | Parser now collapses repeated copies of a test into one result per run; 8 unit tests pass | done locally, not deployed |
| Baseline-diff workflow | Design discussed: compare per test, verdicts beyond flaky, release link via fixVersion | design only, not built |

Two keys tie it together: CI posts the **issue key** (from the branch name) and the commit; the **release** comes from the issue's fixVersion, so CI does not need to know it. A release-tag run is optional.

## Decisions

| Decision | Why |
|---|---|
| Borrow only Zephyr's structure, not a full test-management clone | Too large for 5-6 hours a week |
| Forge CLI pinned at 14.2.0 | Newer CLI needs a newer Node than the user has |
| Deploys run by the user in the Terminal panel | The CLI prompts for analytics in non-interactive mode |
| Repeats of one test in a run count once; mixed pass and fail resolves to flaky | Stops six copies inflating the flake score and hides nothing |
| Compare tests, not flaky counts, for "introduced by this change" | Counts can stay equal while one test is fixed and another breaks |
| Do not limit to flaky: verdicts are regression, newly flaky, fixed, new test | Same comparison covers all four; slower and skipped tests are cut |
| Release view computed from issues' fixVersion | CI only needs to post the issue key and commit |
| Build order: baseline diff, fix story, release view, release snapshot | Cut from the bottom if time runs short |

## Where things are

| Item | Location |
|---|---|
| App folder | `test-impact-jira/` |
| Spec | `SPEC.md`, `IDEA-ANALYSIS.md` |
| Parser, stats, ingest | `src/parsers/playwright.js`, `src/stats.js`, `src/ingest.js` |
| Panel read path | `src/queries.js`, `src/resolvers/index.js`, `src/frontend/index.jsx` |
| Helper scripts | `scripts/new-token.mjs`, `set-forge-token.ps1`, `post-report.ps1` |
| Sample reports | `samples/eshop-playwright-run1.json`, `eshop-playwright-flaky-repeat6.json` |
| eShop fork | `Projects/eShop-test-impact`; GitHub rajeshsatpathy1/eShop, branches `main` (workflow) and `ESHOP-1-slow-render` (injected flaky test) |
| App repo | GitHub rajeshsatpathy1/test-impact-jira (private) |
| Token and web trigger URL | `.env` (git-ignored; never printed) |

## Not verified / open

- The count fix is not deployed. To see it: deploy, then post the clean run and the flaky run with `-Project PLAT`.
- Run counts are single runs, so flake scores come from very little history.
- Not yet checked: Rovo agent "assignable" to work items, .NET TRX or JUnit output, web trigger payload size limit, the "not eligible for Runs on Atlassian" notice.
- The version-released product event name and payload are unconfirmed.
- Auto-creating stories and reading fixVersions need `write:jira-work` and `read:jira-work`: one major-version approval and an upgrade install.
- Next step: write the design into SPEC.md and build the baseline diff per issue.
