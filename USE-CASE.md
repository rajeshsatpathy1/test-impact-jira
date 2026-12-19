# Who it's for, and the use case we're selling

## The decision this tool serves

**"Can this issue go in the release?"** It's asked at every go/no-go, and today a red build can't
answer it.

Jira's release page already shows each issue's builds as passed or failed
([Atlassian docs](https://support.atlassian.com/jira-software-cloud/docs/use-the-release-page-to-check-the-progress-of-a-version/)).
But "failed" doesn't say whether *this issue* caused it. So the person deciding has to ask an
engineer, wait, and often drop an issue that was fine, or ship one that wasn't.

Test Impact turns test results into an answer per issue, in Jira's own terms:
**introduced** (this issue made tests worse), **clean**, or **failing, but not because of this
issue** (it was already broken on the target branch).

## Who sees it

Who makes the release call varies by team. In Scrum the Product Owner or the whole team decides
([Scrum.org forum](https://www.scrum.org/forum/scrum-forum/58130/who-has-responsibility-decide-what-and-when-release)).
In larger organizations a release manager usually runs go/no-go on input from QA, operations and
product. WooCommerce records each decision
as go, no-go, or go with conditions, with names attached
([WooCommerce](https://developer.woocommerce.com/docs/contribution/releases/readiness/)). In most
setups, test results are an *input*. Someone non-technical then has to interpret them.

| Persona | Their question | What Test Impact gives them |
|---|---|---|
| **Product owner / product manager** (primary) | Is this feature ready? Do I cut it from the release? | A plain verdict on the issue. They can keep an issue whose red build isn't its fault, and hold one that made a test flaky. |
| **Release manager / release lead** | What blocks this release, and who is fixing it? | Failures split into "introduced by this issue" and "already broken". Each failure has an owner Bug. |
| **Engineering manager / QA lead** | Who owns this failure? Is flakiness getting worse? | Where the failure started, the PR that probably caused it, an existing Bug or **Create bug**. Flaky tests come with a pass rate. |
| **Developer** (benefits, isn't the buyer) | Why is my PR blocked by a test I didn't touch? | The merge gate fails only on regressions the PR introduced, not on failures it inherited. |

## The abstraction

| What CI knows | What the decision-maker needs | How Test Impact gets there |
|---|---|---|
| 500 test ids, retries, commits, branches | One verdict per Jira issue | Branch and PR names carry issue keys; runs are linked to issues |
| Red vs green | Whose fault | Compares with the target branch **at the same commit** |
| "It passed on retry" | Is it flaky, and how flaky | Repeats on PRs; pass rate across comparable runs |
| A failing test nobody owns | A named owner | Bug drafted with history and the likely culprit PR; the user confirms |
| Logs only engineers read | A question anyone can ask | Rovo agent: "What tests are failing?", "Which failures have no owner?" |

## Why it matters (evidence to quote carefully)

- Developers' biggest cost from flaky tests is **lost trust** in test results, ahead of wasted
  compute ([Gruber & Fraser survey](https://arxiv.org/abs/2203.00483)).
- Developers who see flaky tests often are more likely to **ignore genuine failures**
  ([Parry et al.](https://eprints.whiterose.ac.uk/id/eprint/230090/1/parry2022a.pdf)). Teams that
  stop trusting the suite end up merging real failures
  ([qualitative study](https://arxiv.org/pdf/2112.04919)).
- In one industrial case study, flaky tests cost **at least 2.5% of productive developer time**
  ([TUM](https://mediatum.ub.tum.de/doc/1730194/1730194.pdf)).
- Google found 14% of its large tests flaky over a week
  ([Google Testing Blog](https://testing.googleblog.com/search/label/John%20Micco)). Playwright
  end-to-end suites are large tests.

I found no study that measures how flakiness affects go/no-go decisions directly. Say "release
decisions rest on test results people don't trust", not a made-up number.

## How it differs from what exists

- **Bitbucket Pipelines** detects flaky tests and can quarantine and AI-fix them inside the pipeline
  ([Atlassian](https://support.atlassian.com/bitbucket-cloud/docs/understand-and-manage-flaky-tests-in-bitbucket-pipelines/)).
  That serves the engineer in the CI tool. Test Impact serves the person deciding in Jira. It works
  with GitHub Actions (any CI that can `curl`). Its main question is *whose change made tests worse*,
  not only *which tests are flaky*.
- **Jira's release page** shows build status per issue, but not cause. Test Impact supplies the cause.

## Where the release view can live (findings, 2026-12-19)

- **Jira's release page:** Forge has no module for it, so no app can add anything there.
- **Board cards:** no Forge module puts app data on board cards either. The closest is
  `jira:boardAction`, a menu item in the board's ••• menu that opens the app in a modal with the
  project and board as context. A board that showed each card's Test Impact verdict would be ideal for
  a release manager, and it isn't possible today.
- **Rovo (built and deployed 2026-12-19):** a new action, `get-release-status`, with input `release` (a fix
  version name or a label) and an optional project key.
  1. Search the project's issues with that fix version, or else that label, as the current user (JQL
     through `/rest/api/3/search/jql`, using the existing `read:jira-work` scope; capped at 50 issues).
  2. For each issue, reuse the issue panel's comparison: introduced, clean, failing but inherited, or
     no test runs yet, plus PRs merged or open and failures without an owner.
  3. Return a compact list; the agent writes the go/no-go summary ("2 of 5 issues introduced
     regressions: …; 1 is red only because of a failure already on main").

  This reports **Test Impact's test verdicts**, not Jira's CI build icons. Those come from the
  GitHub for Jira integration, which Forge apps can't read through a public API. No new scopes are
  needed, so existing installs update without asking again. It only works on sites with Rovo, so
  judges on the free developer site would see it only in the video.

## Honest limits (don't overclaim in the video)

- The release roll-up is a **Rovo answer**, not a page: it needs a site with Rovo, and there is no
  release-page or board view (Forge has no module for either).
- Playwright JSON only, for now.
