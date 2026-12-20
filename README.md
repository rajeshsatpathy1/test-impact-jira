# Test Impact for Jira

Test Impact shows, on each Jira issue, what the issue's code did to your automated tests. Your CI
uploads each Playwright test report; Test Impact compares an issue's branch or pull request with its
target branch at the same commit and tells you which tests it **broke**, **fixed** or **made flaky**,
and which failures were already there.

It runs entirely on Atlassian (Forge): reports are stored in your Jira site's app storage, and the app
calls no outside services.

## What you get

- **Issue panel.** On every issue whose branch or pull request was tested: the verdict (nothing
  introduced, or the tests it made worse), tests fixed, flaky tests with their pass rate, and the
  failures the issue did *not* cause, so they aren't blamed on it.
- **Merge gate.** Each pull request upload answers `clean` or `introduced`. A CI job can fail on
  `introduced` and be made a required check, so a pull request that makes tests worse can't merge,
  while a test already broken on the target branch doesn't block everyone.
- **Give a failure an owner.** For a failing test, Test Impact finds where the failure started and the
  pull request that probably caused it, looks for an open Bug that already tracks it, and offers
  **Create bug** with a prefilled draft. The Bug is linked to the issue you're on and owns the
  failure until it's done.
- **Release check in Rovo.** Ask the Test Impact agent "Is Spring sale ready?" with a fix version or
  label. It lists each issue in the release: made tests worse, red only because of failures already
  on the target branch, clean, or not tested yet, and gives an overall call. The go/no-go stays yours.
- **Rovo agent.** Ask "What tests are failing?" or "Help me file a Bug for a failing test". The agent
  only creates a Bug after you confirm the draft.

## Set up (Jira admin, about 10 minutes)

1. **Install** Test Impact on your Jira site.
2. **Open the setup page:** Jira settings > Apps > Test Impact (or **Configure** in Manage apps).
   - Copy the **upload URL** and save it as the `TEST_IMPACT_URL` secret in your CI.
   - Select **Make token**, copy the token and save it as the `INGEST_TOKEN` secret. It is shown once;
     Test Impact keeps only a fingerprint of it. **Make a new token** replaces it at once if it is lost
     or leaked.
3. **Report from CI.** Run Playwright with the JSON reporter
   (`reporter: [['json', { outputFile: 'playwright-report/results.json' }]]`) and add the upload step
   shown on the setup page after your tests.
4. **Name branches after issues**, like `ESHOP-12-fix-cart`. A pull request title can name more issues
   (`ESHOP-12 ESHOP-14: ...`).

Uploads are refused until a token exists.

To try it without a CI pipeline, [JUDGES.md](JUDGES.md) posts two sample reports with `curl`.
[HOW-IT-WORKS.md](HOW-IT-WORKS.md) shows the whole flow, from CI run to merge gate, as a flowchart.

### Upload API

`POST <upload URL>/<operation>?<parameters>` with header `X-Test-Impact-Token: <token>`.

| Operation | Body | Parameters |
|---|---|---|
| `/playwright` | Playwright JSON report (500 tests at most) | `project` (Jira project key, required), `branch`, `commit`, `repo` (`owner/name`), `issue`, `baseline=true` for target-branch runs, and for pull requests `pr`, `target`, `base` (the target commit tested), `title`, `prurl` |
| `/pr-event` | none | `project`, `repo`, `pr`, `state` (`open`, `closed`, `merged`), `merge` (merge commit) |
| `/reset` | none | `project`: deletes all of that project's stored runs |

Answers are fixed JSON messages: `created` (with `verdict` `clean` or `introduced` for pull requests),
`duplicate`, or an error that says which parameter is wrong. A full GitHub Actions workflow with the
merge gate and pull request events is in
[`test-impact.yml`](https://github.com/rajeshsatpathy1/eShop/blob/main/.github/workflows/test-impact.yml)
of the demo repository.

## Permissions and data

| Scope | Why |
|---|---|
| `storage:app` | Store test runs, per-test history and failure owners in this site's app storage. |
| `read:jira-work` | Find open Bugs that may already track a failure, read the Bug issue type, check that an owner issue is in the same project, check that the setup page user is a Jira admin. |
| `write:jira-work` | Link a Bug to the issue you're on. |

- Jira calls run **as the current user**, so Jira's own permissions apply: nobody sees or links an
  issue they couldn't already.
- Stored per site: test ids, titles, results, short error messages, branch, commit, repository and
  pull request names and titles from your reports. The CI step sends no user accounts or emails.
- Data stays in Forge-hosted storage in your site's data residency location. The app makes no
  outbound calls. Logs hold outcomes and counts only.
- After uninstall, Atlassian soft-deletes the app's storage and keeps it for its standard retention
  period (currently 28 days) before destroying it.

## Limits

- Playwright JSON reports only, at most 500 tests per upload (split larger suites).
- A test counts as flaky when it both passed and failed in comparable runs; pull requests should repeat
  tests (for example `--repeat-each 3`) to give enough evidence.
- The verdict needs a target-branch run of the same base commit; without one the panel says so rather
  than guessing.

## Support

Open an issue at [github.com/rajeshsatpathy1/test-impact-jira/issues](https://github.com/rajeshsatpathy1/test-impact-jira/issues).

## Development

```sh
npm install
npm test          # unit tests (node --test)
npm run lint
forge deploy      # needs an interactive terminal
forge install     # once per site
```

- `INGEST_TOKEN` as a Forge environment variable is a **development fallback only**: a site uses it
  until its admin makes a site token. Leave it unset in production.
- `SCOPING-DESIGN.md` explains the design decisions; `src/` is organised as web trigger (`webtrigger.js`,
  `ingest.js`), comparison (`diff.js`, `queries.js`), owners (`owner.js`, `ownership.js`), Rovo actions
  (`agent.js`), setup (`setup.js`, `admin/`) and UI (`frontend/`).
