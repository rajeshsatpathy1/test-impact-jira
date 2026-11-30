# SPEC: Test Impact for Jira (revised 2026-11-30)

**Category:** Apps for Software Teams. **Deadline:** Tue 2026-12-22 12:00 pm PT; aim to submit by evening of Dec 21. The user submits.
**One line:** CI posts test results to Jira; Test Impact compares each change against its baseline, shows which regressions and flaky tests an issue introduced, rolls that up per release, and lets a Rovo agent answer "what is blocking this release?".
**Users:** QA/dev leads and engineers running automated tests in CI with Jira Cloud.
**Gap:** Trunk, BuildPulse and Datadog detect flakiness outside Jira; Xray and Zephyr manage tests but do thin failure analysis. Nobody ties a new flaky test to the issue that introduced it and the release it puts at risk (see `IDEA-ANALYSIS.md`).

## What changed in this revision
| Change | Why |
|---|---|
| Compare per test, baseline vs change, with 4 verdicts (not just flaky counts) | Counts hide swaps; the same diff covers regressions too |
| Runs carry an issue key from the branch name; releases come from fixVersion | CI only needs to know the branch; no release config in CI |
| Push every run to Jira's own Builds API (`devops:buildInfoProvider`) with test counts | Shows in the issue's Development panel and lands in Teamwork Graph as an External build linked to the issue, for free |
| Teamwork Graph moves from "no" to stretch bonus | Bonus counts apps that consume the Teamwork Graph API; release -> work items -> builds is a natural query |
| Web trigger switches to `static` response | `dynamic` is why `forge deploy` says "not eligible for Runs on Atlassian" |
| Ingest hardening: batch KVS writes, compact run records | Current code does 2 sequential KVS calls per test inside a 55 s web trigger and stores full titles per run (KVS objects max 240 KiB) |
| Fix stories created through a Rovo action the user confirms, plus a sweep on version released | Keeps writes visible and gives the agent a real job; avoids silent issue spam |
| Done-gate (workflow validator) dropped | Risky in a demo; slow to build |

## Flow
1. **CI (GitHub Actions, eShop fork):** runs Playwright with the JSON reporter, then POSTs to the web trigger with `project`, `branch`, `commit` and `issue` (parsed from a branch like `ESHOP-12-fix-cart`; `baseline=true` on the default branch). On change branches it uses `--repeat-each=3` so verdicts have evidence.
2. **Ingest (web trigger, static responses):** token check, parse, collapse repeats, store a compact run, batch-update per-test stats, then push a Build (with `testInfo` counts) to Jira for the issue key.
3. **Diff engine:** for an issue, baseline = last 10 default-branch runs before the issue's first run; candidate = the issue's runs. Per test verdict:

| Verdict | Rule |
|---|---|
| Regression | Passed on baseline; failed in every candidate run |
| Newly flaky | Stable on baseline; mixed results or retry-pass on the change |
| Fixed | Failing or flaky on baseline; stable on the change |
| New test | No baseline history; marked "introduced" if flaky or failing |

   Fewer than 3 candidate runs -> shown as "low evidence", never as a hard verdict.
4. **Issue panel:** "Introduced by this issue" (regressions, newly flaky, new failing tests) above the existing stats and runs.
5. **Release view (project page):** pick a version; list issues with that fixVersion (JQL) and their unresolved verdicts; release is "at risk" if any remain.
6. **Rovo agent + actions:** `getIssueTestImpact`, `getReleaseRisk`, `getFlakyTests`, `createFixStory` (agent proposes, user confirms; one story per test, de-duplicated, linked to the source issue, label `test-impact`).
7. **On version released (`avi:jira:released:version`, confirmed in Forge docs):** snapshot the release report as the next baseline; create fix stories for anything still unresolved.

## Data model (Forge KVS; summaries only, no raw traces)
| Key | Value |
|---|---|
| `run:<project>:<startedAt>:<runId>` | runId, branch, commit, issueKey, baseline flag, counts, compact executions `[testId, status, retries, durationMs, errorSignature]` |
| `runidx:<project>:<issueKey>:<startedAt>` | runId (index so the diff reads only that issue's runs) |
| `test:<project>:<testId>` | title, file, project, rolling stats, flakeScore, lastErrorMessage |
| `story:<project>:<testId>` | created fix-story key (de-duplication) |
| `snapshot:<project>:<versionId>` | per-test verdicts at release time |

Stay on KVS; switch to Forge SQL only if the diff queries get slow (SQL needs another major version upgrade).

## Modules and scopes
Modules: `jira:issuePanel` (exists), `webtrigger` (static), `devops:buildInfoProvider`, `jira:projectPage`, `trigger` on `avi:jira:released:version`, `action` (rovo), `rovo:agent`, optional `rovo:mcp`.
Scopes: `storage:app` (have), `read:jira-work`, `write:jira-work`, `write:build-info:jira`; optional `read:graph:*` for Teamwork Graph. **Add all in one deploy** so there is one major-version approval and one `forge install --upgrade`.

## Bonus targets ($1,500 each, stackable)
| Bonus | Plan | Cost |
|---|---|---|
| Rovo agent/actions | Core: agent + 4 actions | Medium |
| Atlassian MCP (`rovo:mcp`) | Same actions exposed as tools; remind judges to enable them | Small once actions exist |
| Teamwork Graph | Release view or agent reads release -> work items -> builds via Teamwork Graph API (Preview, persisted query) | Medium, stretch |
| Marketplace | Only if time remains | Large (listing, policies) |

Not possible natively: assigning a Forge `rovo:agent` to a work item. Docs show assignment, @mention and workflow binding only for `rovo:agentConnector` (remote agents), which needs a hosted backend and breaks Runs on Atlassian. Our agent works in Rovo chat on the issue.

## Week-by-week (about 5-6 h/week, about 18 h left)
- **Now to Dec 5:** deploy the count fix; static web trigger; ingest hardening; `issue`/`baseline` params; GitHub Actions workflow in the eShop fork posting to Jira.
- **Dec 6-12:** ~~diff engine + unit tests; "Introduced by this issue" panel section~~ (done 2026-11-30: `src/diff.js`, verified on ESHOP-1); Builds API push; scopes added in one deploy.
- **Dec 13-19:** Rovo actions + agent (incl. `createFixStory`); release project page; `rovo:mcp` if actions are stable; clean install on a second site; README.
- **Dec 20-22:** video (one journey: branch -> flaky test introduced -> panel -> release at risk -> agent creates fix story), submission text in the user's own words, install link tested from a second account.

## Cut first (in order)
1. Marketplace. 2. Teamwork Graph read. 3. Version-released sweep and snapshots (baseline stays "last 10 default-branch runs"). 4. `rovo:mcp`. 5. Release project page (agent answers the release question instead). 6. Agent last. Never cut the video, real CI ingestion, or the per-issue diff.

## Done criteria
A judge installs via link, sees seeded eShop data, opens an issue showing a test it introduced, opens the release view showing that release at risk, and asks the agent to create the fix story. One clear journey, under 5 minutes in the video.

## Open / not verified
- Whether Jira's release page shows failing-build warnings from Builds API data (expected; check after the first push).
- Whether Builds API data counts toward the Teamwork Graph bonus on its own; plan assumes we must also read the graph.
- .NET API tests: MTP writes TRX; parser for TRX is post-deadline unless time remains.
- GitHub Actions run in the eShop fork end to end (needs the TEST_IMPACT_URL / TEST_IMPACT_TOKEN secrets).
