# Test Impact: scoping by pull request, base, repo and service

Status, 2026-12-05: pieces A and C are built (3.7.0), empty reports are rejected (3.8.0), piece D slices 1-3 are built and tested from GitHub Actions (3.9.0-3.12.0), piece B is a proposal.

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

## Piece D: pull requests as the unit
In most teams the pull request (PR) is where review and merge decisions happen, so it is the natural unit to compare. The Jira issue key stays the link to Jira; the PR becomes the thing whose runs are compared.

### Enterprise flow
```mermaid
flowchart LR
  I["Jira issue KEY-123"] --> B["Branch KEY-123-x"]
  B --> P["PR into target branch"]
  P --> C["CI on PR merge commit"]
  C --> R["Review and required checks"]
  R --> M["Merge: squash, merge or queue"]
  M --> T["CI on target branch"]
```

### How the base works for PRs
GitHub's `pull_request` event tests a merge commit: the PR's changes on top of the target branch's current tip. So the base is `pull_request.base.sha`, not the merge base. Both cases mean the same thing: **the target-branch commit the tested code is built on**. Matching against the target branch's run of that commit works unchanged. The comparison is computed when the panel opens, so a baseline run that arrives late fixes the panel on the next view.

### What CI sends for a PR run (new fields in bold)
| Field | GitHub value | Used for |
|---|---|---|
| branch | `github.head_ref` (the PR's source branch) | Issue key from the branch name |
| commit | `github.sha` (the merge commit) | Run identity |
| base | `github.event.pull_request.base.sha` | Baseline run of that commit |
| **pr** | `github.event.pull_request.number` | Group runs per PR |
| **target** | `github.base_ref` | Compare with that branch's runs (main, release/x, develop) |
| **title** | `github.event.pull_request.title` | More issue keys: `ESHOP-1 ESHOP-2: ...` puts the run on both issues |
| **prurl** | `github.event.pull_request.html_url` | Link from the panel to the PR |

### Gaps and where they are handled
| # | Gap | Today | Plan |
|---|---|---|---|
| 1 | PR as the unit | an issue's runs in one repo are pooled; two PRs, or an abandoned PR and its replacement, mix | slice 1: group by repo + PR, link to the PR |
| 2 | PR lifecycle | runs of a closed, unmerged PR still count | slice 2: a `pull_request: closed` job posts closed/merged; closed PRs drop out, merged ones show as landed |
| 3 | Target branch | baseline is always the default branches | slice 1: baselines kept per branch; a PR into `release/2.3` compares with `release/2.3` runs |
| 4 | Several issues per PR | one key, from the branch | slice 1: keys from branch and PR title; the run shows on each issue |
| 5 | Merge queue runs | a queue run holds several PRs | later: recognise queue branches, show them as context, never attribute |
| 6 | PRs from forks | secrets are withheld, nothing is posted | document the two-step pattern: tests upload an artifact, a trusted `workflow_run` job posts it |
| 7 | One shared ingest token | every repo uses the site token | later: per-repo tokens or GitHub OIDC verification |
| 8 | Merge gate | CI only learns "created" | slice 3: static responses `created-clean` / `created-introduced` so a required check can block a merge |
| 9 | Scale | 500 tests per run, 240 KiB values, ~200-entry read caps | later: sharding or Forge SQL |
| 10 | Other CI and SCM | GitHub workflow only | parameters are generic; add a Bitbucket Pipelines example |

### Slice 1 rules
- A run with `pr` is never a baseline run.
- Issue keys: explicit `issue`, then the branch, then every key in `title` (same project, no duplicates). The run is indexed under each.
- Baseline runs are indexed per branch. A run with `target` compares with that branch's baseline runs; without `target`, with the default baseline branches as before.
- On the panel, runs are grouped by repo and PR; runs without a PR (push-based CI) form their own group per repo, as before.

### Merge gate (D3): why not just "tests must pass"?
The gate is optional in the design: a team turns it on by making `test-impact-gate` a required status check on its target branch. On the eShop fork this is set on `main` (checked 2026-12-06: the only required check is `test-impact-gate`, from GitHub Actions; admins can bypass; PR #1 shows as blocked).

**What it changes compared with a plain "all tests pass" check:**

| Situation | Plain check | `test-impact-gate` |
|---|---|---|
| `main` is green, the PR breaks a test | blocks | blocks (regression) |
| A test already fails on `main`, the PR doesn't touch it | blocks every PR until someone fixes `main` | passes (unchanged) |
| A test is flaky on `main` | blocks at random | passes unless it got worse |
| The PR makes a stable test fail 1 of 3 times | can pass if a retry passes | blocks (newly-flaky) |
| The PR fixes a broken test | nothing special | shown as fixed on the Jira issue |
| No baseline run for the base commit | same | falls back to time or newest; with no baseline at all, every failure counts as new-failing, so it acts like the plain check |

**Where the argument is weak (checked, not assumed):**
- **It only helps when `main` isn't green.** On a healthy `main` the gate gives the same answer as a plain check, and it adds an outside service to the merge path. PR #1 was this case: `main` was green, and both `test-and-report` and the gate failed. PR #2 shows the difference (verified 2026-12-07):
  - `main` at `9279893` has a test broken on purpose (`[injected-broken-on-main]`), and that commit's baseline run stores it as failing.
  - PR #2 only adds a comment. Its upload got `{"status":"created","verdict":"clean"}`, with the broken test failing 3 of 3.
  - On GitHub, `test-and-report` failed and `test-impact-gate` passed, so the PR is mergeable (`UNSTABLE`, not `BLOCKED`).
  - On the Jira panel, PR #2 shows "nothing introduced"; the broken test is listed only under "Needs attention" for the project.
- **It can be done in CI alone.** One repo can get most of this without the app: a job downloads `main`'s last test-report artifact and compares. The app adds four things that are awkward in plain CI:
  - finding `main`'s run of the exact base commit, which a CI job has to look up in another workflow, and those artifacts expire;
  - history across runs, which is needed to call a test flaky;
  - the same verdict the Jira panel shows;
  - a story that spans several repos in one view.
- **Not unique.** Commercial flaky-test tools offer a similar "new failures only" check. They were not compared in this session. The part that stands out is the link to the Jira issue, not the gate itself.
- **Risks:**
  - If a test already fails on `main` and the PR breaks it again for a different reason, the gate stays quiet.
  - Passing PRs past red tests can make a broken `main` normal.
  - If the app is unreachable, the gate only warns (fails open).
  - `REPEAT_EACH=3` triples PR test time.
  - Time and newest fallbacks give weaker baselines, but the gate still judges them.

**Position:** The pitch is "a PR isn't blamed for breakage already on `main`, and the result shows on the story". It is not "replaces CI". Keep `test-and-report` visible but not required, and require only the gate. Possible change: make the gate warn instead of fail when the baseline match isn't `base`.

## Piece E: release readiness page (proposal)
**Who it's for:** a release planner. They don't read test tables; they ask "which stories in this release are ready to merge or ship, and what is blocking the others?" Today the only view is the issue panel, one story at a time.

### Where it lives in Jira
| Surface | Module | Role |
|---|---|---|
| **Project page**: a "Test Impact" tab in the project's horizontal navigation | `jira:projectPage` (UI Kit, `render: native`) | Main view. URL `/jira/{type}/projects/{key}/apps/{appId}/{envId}`. Subpages are Custom UI only, so in UI Kit it is one page with a picker. |
| **Searchable fields on each story** | `jira:entityProperty` (issue) | Planners keep working in their own filters, boards and dashboards: `testImpactState = "blocked-own" AND fixVersion = "2.3"`. |
| Dashboard gadget | `jira:dashboardGadget` | Later. Reads the same summary. |
| Releases page | not checked | Not verified whether any Forge module can add to the version detail page. The project page takes a fix version instead. |

### What the page shows
- **Picker:** fix version (unreleased first) or sprint, plus a free JQL box for advanced use. Default: the next unreleased version.
- **Headline counts:** Ready · Blocked by own change · Weak evidence · Not tested · Landed.
- **One row per story:** key and summary (link), Jira status, readiness lozenge, repos/PRs (links), introduced count, last run time, reason text ("PR #3 makes 2 tests worse", "compared by time, not by base commit").
- **Failing on the target branch** (separate box): tests failing in the newest baseline run of each target. They aren't blamed on any story. Later, piece F's "create a Bug" button goes here.

### Readiness rules (per story, from data the panel already computes)
Rules are checked in this order, and the first one that matches decides the state:
1. **Not tested:** no runs, or only closed PRs.
2. **Blocked by own change:** any active group has `introducedCount > 0`.
3. **Weak evidence:** clean, but some group's `baselineMatch` is `time` or `none`, or `olderRuns` shows the newest runs are on an old base.
4. **Landed:** every active PR is merged. Sub-label "tested on target" when `landedTested`, else "not yet tested on target".
5. **Ready:** clean, with at least one PR and every group compared at its base commit.

A story with no linked PR but with pushed-branch runs follows the same rules, using its branch groups.

### Moving parts and how each is handled
| Part | Finding | Decision |
|---|---|---|
| **Which stories are in the release** | `POST /rest/api/3/search/jql` and `GET /rest/api/3/project/{key}/version` both need `read:jira-work` (checked against the API spec). The app has only `storage:app` today. | Add `read:jira-work`. Call with `asUser()` so planners only see issues they're allowed to see. |
| **Cost of computing readiness** | `issueImpact` reads the run index, runs, baseline entries and PR states for **one** issue. Doing that for 30–100 stories in one resolver call risks the time limit and many KVS reads. | Store a small **summary per issue**, `sum:<p>:<issueKey>` = `{state, introducedCount, prs:[{repo,pr,state,url}], baselineMatch, lastRunAt, reason}`. Recompute it whenever that issue's runs change (ingest, `/pr-event`). The page then makes one JQL call plus `batchGet` reads in batches of 25. |
| **Summary going stale** | A new baseline on `main` can change a story's verdict without any run of that story (for example, `main` fixes the test). | When a baseline run is stored, mark summaries for that repo and target as stale (`staleSince`). The page shows "stale, recomputing" and recomputes those stories on open, up to a limit, with a "Recompute" button for the rest. |
| **Searchable fields** | Setting an issue property needs `write:jira-work`. Searchable fields are declared with `jira:entityProperty` (up to 100 values per app, types string, number or date). Writes come from the webtrigger, where there's no user, so they use `asApp()`. | Property `testImpact` = `{state, introduced, prs, lastRun}`. Search aliases: `testImpactState` (string), `testImpactIntroduced` (number), `testImpactLastRun` (date). Written from the same code that writes the summary. Optional; can ship after the page. |
| **New scopes** | Adding scopes means each site must approve the upgrade (`forge install --upgrade`). | Add both scopes in one release. Before submitting, confirm the app still qualifies as Runs on Atlassian; it only calls Atlassian APIs, so it should. |
| **Data security policies** | The scope check flags JQL search and issue properties as blockable by an admin's data security policy. | If a call is blocked, the page falls back to "Can't read issues; check app access rules" instead of an empty list. |
| **Project context** | The project page gets the project key from its context, the same way the panel gets the issue key. | Reuse `getOverview`'s project check. Projects with no runs show the same "nothing linked yet" setup help. |
| **Versions** | The ESHOP project has no fix versions yet. | Demo setup (for the user): create version `2.3`, put ESHOP-1 and a second story in it. |

### Data flow
```
CI upload / pr-event ─► ingest ─► runs + index (as today)
                                └► recompute sum:<p>:<issue> for each affected issue key
                                   └► (optional) PUT issue property testImpact (asApp)
baseline upload ─────► ingest ─► mark sum:* for that repo+target stale
Project page ─► resolver getReleaseReadiness({projectKey, version|sprint|jql})
                ├► search/jql (asUser): keys, summary, status, fixVersions
                ├► batchGet sum:<p>:<key> (25 per batch); recompute missing or stale ones, up to a limit
                └► failing-on-target box: newest baseline run per repo+target
```

### Gaps this page does not close
- **"Ready" covers Playwright results only.** Reviews, other test suites and deploys aren't included. The Builds API push (planned) and JUnit/TRX ingest widen it.
- **Breakage already on the target branch isn't owned by any story.** The box lists it; piece F (create a Bug for it) gives it an owner.
- **"Is the target newer than my last run?"** can't be known without asking GitHub for the target's tip. The planner sees `olderRuns` and the last run time instead.
- **Size:** about 100 stories per version is assumed. Above that, the page loads results a page at a time.

### Build order for E
| Step | Change | Size |
|---|---|---|
| E1 | `sum:` summary written on ingest and pr-event, plus a backfill for existing issues; unit tests for the readiness rules (pure function in `runmeta.js` or `diff.js`) | small |
| E2 | `jira:projectPage` with version/sprint picker, story table, headline counts, failing-on-target box; `read:jira-work` scope | medium |
| E3 | Stale marking on baseline runs, recompute on open | small |
| E4 | `jira:entityProperty` + `write:jira-work`, property written with the summary | small |
| E5 (later) | Dashboard gadget over the same summaries | small |

## Piece F: give a failure an owner (create or link a Bug) (F1–F3 done, 4.2.0)
**Problem:** the gate rightly doesn't blame a PR for a test that already fails on the target branch, such as `[injected-broken-on-main]` in the PR #2 demo. But then nobody owns that failure, and a red `main` starts to feel normal. Wherever the app shows such a failure, it should offer one click to give it an owner. This builds on SPEC item 6 (`createFixStory`).

### Where the button shows
- **Issue panel:** on a test that is failing or flaky on the baseline (the "Needs attention" list, and "unchanged" failures inside a PR group).
- **Project page (piece E):** the "Failing on the target branch" box.
- **Rovo chat:** when someone asks "what's failing on main?".

### What the button does
1. **Check whether a Bug already tracks it.**
   - First look in KVS: `owner:<p>:<testId>` gives the issue key.
   - Then a JQL search catches Bugs filed by hand: `labels = test-impact AND text ~ "<test title>"`.
   - If one is found, show "Tracked by ESHOP-7" and a **Link to this issue** button instead of **Create bug**. This avoids duplicates.
2. **Create:** open Jira's own create dialog, `CreateIssueModal` from `@forge/jira-bridge`, with fields already filled:
   - project and the Bug issue type;
   - summary "Test failing on main: <title>";
   - label `test-impact`;
   - a description in Atlassian Document Format: repo, target branch, error signature, the first baseline run where it failed and its commit, how often it failed, and links to the run and the issue the user is on.

   The user can edit the fields and presses Create, so nothing is filed silently.
3. **Relate:** `onClose` returns the new issue's id.
   - The app links it to the issue the user is on with `POST /rest/api/3/issueLink`, type "Relates", from the frontend through `requestJira`, so the user's own permissions apply.
   - It stores `owner:<p>:<testId>` = the Bug key.
4. **Close the loop:** the test is then also indexed under the Bug, so the Bug's own panel shows it failing. When a PR for the Bug makes it pass, it shows as **fixed** there.

**Who caused it (when we can tell):** find the first baseline run where the test went from passing to failing.
- If that commit is a recorded PR's `mergeCommit` (from D2), the description says "First failed after PR #n (ESHOP-x) landed", and that issue is offered as the link target.
- Otherwise it says "first failed at <commit>, pushed without a PR".
- If the test was already failing when Test Impact first saw it, it just says "failing since first seen".

### Where Rovo helps
The panel opens Rovo in place with `rovo.open({type: 'forge', agentKey, prompt})` from `@forge/bridge`. This works in all Jira modules, but only for an agent in the same app. `rovo.isEnabled()` decides whether the **Ask Rovo** button shows; the plain **Create bug** button always works.

| Rovo piece | Job |
|---|---|
| `rovo:agent` "Test Impact" | Prompt: explain a failure in plain words, decide whether it looks like a real break or a flake (from the pass/fail history), and draft a Bug. **Always ask the user to confirm before creating anything.** |
| action `get-test-failure` (GET) | Returns history, error signatures, first failing commit, the suspected PR or issue, and any existing Bug. It reads the issue from the action's `context`, not from what the model typed. |
| action `find-similar-bugs` (GET) | JQL over open Bugs with label `test-impact`, plus other failing tests with the same error signature. The agent groups failures that look like one cause into a single Bug. |
| action `create-bug-for-test` (TRIGGER) | Creates the issue as the user, adds the link and label, stores the owner. It refuses if an owner already exists. |

What AI adds over the plain button:
- a readable description and suspected cause taken from the error text and history;
- grouping several failures with one cause into one Bug;
- answering "is this new or old?".

What it doesn't change: the facts (first failing commit, owner, verdicts) come from our data, not from the model.

### Moving parts
| Part | Finding | Decision |
|---|---|---|
| Scopes | Linking needs `write:jira-work`, and the JQL check needs `read:jira-work`. Today the app only has `storage:app`. Piece E adds the same two. | Add both once, for E and F. The site must approve the upgrade; that's the user's step. |
| Create dialog in UI Kit | The `@forge/jira-bridge` page says UI Kit and Custom UI, and lists issue panel and project page as supported, but the `CreateIssueModal` page itself says "Custom UI". | Test in our panel first. Fallback: the Rovo action, or a small form in a `Modal` that creates the issue through `requestJira`. |
| Bug issue type | The issue type id differs per project. | Look up the project's issue types, prefer "Bug", else "Task". |
| Runs on Atlassian | `rovo:agent` and `action` aren't on the ineligibility list (remotes, external fetch, dynamic web triggers). `rovo:agentConnector` would need a remote, so we don't use it. | Run `forge eligibility` after deploying. |
| Agent safety screening | Atlassian may screen Forge agents, and the Acceptable Use Policy applies. | Keep the prompt narrow; writes only after the user confirms. |
| Codegeist | Rovo agent/action is a $1,500 bonus that stacks with the main prizes (CODEGEIST-CONTEXT). | This gives the agent a real job instead of a chat demo. |

### Demo story (fits the PR #1/#2 setup)
1. PR #1 is blocked: it introduced a flake.
2. PR #2 isn't blamed: the broken test already fails on `main`.
3. On ESHOP-1's panel, the broken test shows **Create bug**. With Rovo on, **Ask Rovo** opens chat with a draft saying "first failed at `10a9c74`, pushed without a PR". The user confirms, and ESHOP-n is created and linked to ESHOP-1.
4. The ESHOP-n panel shows the test failing. A later fix PR shows it as **fixed**.

### Build order for F
| Step | Change | Size |
|---|---|---|
| F1 (done) | "First bad baseline run" and owner lookup (pure function, unit tests); `owner:` KVS key | small |
| F2 (done) | Panel button: existing-Bug check, `CreateIssueModal`, link, store owner; scopes shared with E | medium |
| F3 (done) | `rovo:agent` + 3 actions; **Ask Rovo** button through `rovo.open` | medium |
| F4 | Same button on the project page box (after E2) | small |

**What testing in Jira showed (2026-12-11/12):**
- `CreateIssueModal` works from our UI Kit panel, so the fallback form wasn't needed. ESHOP-2 was created from the panel and linked to ESHOP-1.
- The agent's create step asks for two confirmations: our prompt's question, then Rovo's own "Please review" card for CREATE actions. ESHOP-3 was created that way and then closed.
- A closed owner Bug kept owning the test. Fixed: an owner Bug in a done status no longer counts.
- The Bug's opening sentence said "failing on main" even for failures seen only on changes. Fixed.

## Not covered (later)
- **Repo A's change breaks repo B at runtime:** B's tests on `main` fail after A deploys. This needs B's runs to record which versions of A's services they ran against, then a lookup from that version to the issue that built it. Jira's Builds API, the next planned item, stores the issue-to-commit link, so it becomes possible after that.
- **Changes that only go through RabbitMQ events** (Ordering publishes, OrderProcessor and Payment react): only covered if written as `dependsOn` in the map.
- **.NET unit and functional test results:** the per-service tests are not ingested yet. Today only Playwright reports are read.

## Build order
| Step | Change | Size |
|---|---|---|
| 1 (done) | A + C: `repo` and `base` fields, per-repo baselines, merge-base baseline pick, two extra lines in the workflow | small |
| 2 | B for Playwright: read the map in CI, send `changed`; app splits tests into in scope and outside | medium |
| 3 | Ingest JUnit or TRX so .NET tests count per service | larger, optional |
| D1 (done) | PR as the unit: `pr`, `target`, `title`, `prurl`; per-branch baselines; group by repo + PR; workflow on `pull_request` | medium |
| D2 (done) | PR lifecycle (closed, merged): `/pr-event`, closed PRs not counted, merged shown as landed | small |
| D3 (done) | Merge gate: uploads answer 201 with `"verdict":"clean"` or `"introduced"`; a separate `test-impact-gate` job fails on introduced and only warns when there is no verdict | small |
