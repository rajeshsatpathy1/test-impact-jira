# Devpost submission draft

Fill the `<…>` placeholders, read it through, then paste section by section. You submit; nothing here
has been posted.

- **Project name:** Test Impact for Jira
- **Tagline (under 200 characters):** Can this issue ship? Test Impact tells you on the Jira issue: which tests its change broke or made flaky, and which failures it only inherited from main.
- **Category:** Apps for Software Teams
- **Bonus prizes:** Rovo agents (`rovo:agent` with four `action` modules)
- **Installation link:** `<console install link>`
- **Demo video:** https://youtu.be/33QJXhG1sLk
- **Thumbnail (3:2):** `assets/devpost-thumbnail.png` (1200×800, from the app logo)
- **Repository:** https://github.com/rajeshsatpathy1/test-impact-jira
- **Built with:** Forge, UI Kit, Forge KVS, web triggers, Rovo, Jira REST API, Playwright, GitHub Actions, JavaScript

---

## Inspiration

On release day, someone has to decide what ships: a product owner, a release manager, the team.
Jira already shows them each issue's builds, and some are red. But red only says *something* failed,
not whether *this issue* caused it. So the decision waits on an engineer, or gets made on a guess:
a feature is cut for a failure it inherited, or one ships with a test it made flaky. Research on flaky
tests finds the worst costs are wasted developer time and lost trust in test results, and teams that stop trusting them end up
ignoring real failures. We wanted the answer on the Jira issue, in words the person deciding can use.

## What it does

Your CI uploads each Playwright JSON report to Test Impact. For every issue whose branch or pull
request was tested, Test Impact compares that run with the target branch **at the same commit** and
shows on the issue:

- the tests this issue **broke**, **fixed** or **made flaky** (with pass rate across repeats);
- the failures it **did not cause**, because they already failed on the target branch, so they aren't
  blamed on it;
- for a failing test with no owner: where the failure started, the pull request that probably caused
  it, any open Bug that already tracks it, and **Create bug** with a prefilled draft linked to the
  issue.

The same verdict, `clean` or `introduced`, comes back to CI as a **merge gate**: a pull request that
makes tests worse fails a required check, while a test already broken on main doesn't block everyone.

For the release decision, ask the **Rovo agent** "Is Spring sale ready?" (a fix version or label). It
checks every issue in the release and answers in plain words: which issues made tests worse, which are
red only because of failures already on main, which are clean or untested, and an overall call, with
the go/no-go left to you. The same agent answers "What tests are failing?" and "Which failures have no
owner?", and drafts a Bug, creating it only after you confirm.

## How we built it

- **Forge only, no outside services.** A `jira:issuePanel` (UI Kit) shows the results; a
  `jira:adminPage` is the setup page; a `webtrigger` receives uploads; `rovo:agent` with four
  `action` modules is the agent, including a release check that searches a fix version or label
  as the current user and reuses the issue panel's comparison for each issue. Reports are stored in Forge KVS in the customer's own site; the app
  makes no outbound calls.
- **Comparison at the same commit.** Each pull request upload carries the target commit it was tested
  on. Test Impact compares against the target branch's run of that commit, so failures merged into
  main by other issues aren't attributed to this one.
- **Flaky detection from evidence.** Pull request runs repeat each test (3× in the demo CI). A test
  that both passed and failed in comparable runs is flaky; its pass rate is shown.
- **Security.** Uploads need a per-site token that a Jira admin makes on the setup page; only a
  fingerprint is stored and it can be rotated at once. Web trigger answers are fixed JSON messages.
  Jira calls run as the current user, so Jira's permissions apply.
- **Real demo, not a mock.** The demo runs on a fork of Microsoft's eShop reference app with its real
  Playwright suite in GitHub Actions, including a merge-gate job and pull request open/merge/close
  events.
- 60 unit tests cover the report parser, run comparison, ownership and setup.

## Challenges we ran into

- Choosing the right baseline: comparing with "latest main" blames a PR for anything merged after it
  branched. Using the exact commit the PR was tested on fixed that.
- Keeping storage calls within Forge limits on large suites: per-test history updates are batched.
- CI drift: the newest GitHub runner image wasn't supported by the Playwright version eShop uses, so
  the workflow pins its runner.
- Testing the judge's path: the install link was tested from a separate, non-contributor account on a
  fresh developer site, and the guide's sample uploads were run end to end there.

## Accomplishments we're proud of

- The merge gate distinguishes "you broke it" from "it was already broken", which is the question
  teams actually argue about.
- A judge can install it and see results in about five minutes without any CI (see `JUDGES.md`).

## What we learned

<one or two sentences in your own words: Forge, Rovo actions, something about flaky tests>

## What's next

- The verdict on board cards. Forge has no module that shows app data on board cards or on Jira's
  release page today; if Atlassian adds one, that's where release managers would see it first.
- More report formats (JUnit XML, so Jest, pytest and .NET suites work).
- Bitbucket Pipelines and GitLab CI examples.
- A project-level view of the flakiest tests and their owners.

---

## How it meets the technical requirement

Test Impact is a Forge app (`manifest.yml` with `jira:issuePanel`, `jira:adminPage`, `webtrigger`,
`rovo:agent` and `action` modules) that integrates **Jira** (issue panel, release search, Bug lookup
and creation, issue links) and **Rovo** (an agent with four actions over the app's data). It runs entirely on
Forge, with data in Forge storage in the customer's site.

## Try it (for judges)

1. Install from the link above on a Jira Cloud site where you're an admin.
2. Follow [`JUDGES.md`](https://github.com/rajeshsatpathy1/test-impact-jira/blob/main/JUDGES.md):
   copy the upload URL, make a token, run two `curl` commands that post sample reports, then open the
   issue's Test Impact panel. About 5 minutes; no CI needed.
3. The Rovo agent (including the release check) needs a site with Rovo; the free developer site has
   none, so the video shows it there. Everything else in the video works on the free site.
4. The install link stays live through judging; please report problems on the repository's Issues.

## Bonus prize write-up: Best Agents (Rovo)

The app ships a `rovo:agent` ("Test Impact") with four `action` modules that work on the app's own
stored test results, all calling Jira as the current user:

- `get-release-status`: "Is Spring sale ready?" Finds the release's issues (fix version, else label)
  and returns each issue's verdict: made tests worse, red only from failures inherited from the target
  branch, clean, or untested. The agent turns it into a go/no-go summary and leaves the call to the user.
- `list-failing-tests` and `get-test-failure`: what is failing, where the failure started, the likely
  pull request, open Bugs that may already track it, and other tests with the same error.
- `create-bug-for-test` (`CREATE`): files a Bug only after the user confirms the draft in the chat,
  links it to the issue they're on and records it as the failure's owner. AI-written notes are marked
  as such in the Bug.

The agent's facts come only from these actions; its own reading of an error is labelled as an opinion.

## Credits

The demo pipeline runs on a fork of Microsoft's open-source eShop reference app (MIT licence),
with a few demo tests and a CI workflow added, as a realistic codebase to test.
Test Impact itself does not include eShop code.
