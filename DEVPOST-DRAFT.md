# Devpost submission

## Project name

```
Test Impact for Jira
```

## Elevator pitch

```
Can this issue ship? Test Impact tells you on the Jira issue: which tests its change broke or made flaky, and which failures it only inherited from main.
```

## Thumbnail

`assets/devpost-thumbnail.png`

## About the project

```markdown
## Inspiration

On release day, someone has to decide what ships: a product owner, a release manager, the team. Jira already shows them each issue's builds, and some are red. But red only says *something* failed, not whether *this issue* caused it. So the decision waits on an engineer, or gets made on a guess: a feature is cut for a failure it inherited, or one ships with a test it made flaky.

Recent numbers show how costly that question is. Developers spend a median of 4 hours working out whether a CI failure was caused by their change ([Huang et al., 2026](https://arxiv.org/abs/2605.05564)). At Atlassian, flaky tests cause about 15% of Jira backend CI failures, and reruns waste over 150,000 developer hours a year ([Atlassian Engineering, 2025](https://www.atlassian.com/blog/atlassian-engineering/taming-test-flakiness-how-we-built-a-scalable-tool-to-detect-and-manage-flaky-tests)). We wanted the answer on the Jira issue, in words the person deciding can use.

## What it does

Your CI uploads each Playwright JSON report to Test Impact. For every issue whose branch or pull request was tested, Test Impact compares that run with the target branch **at the same commit** and shows on the issue:

- the tests this issue **broke**, **fixed** or **made flaky** (with pass rate across repeats);
- the failures it **did not cause**, because they already failed on the target branch, so they aren't blamed on it;
- for a failing test with no owner: where the failure started, the pull request that probably caused it, any open Bug that already tracks it, and **Create bug** with a prefilled draft linked to the issue.

The same verdict, `clean` or `introduced`, comes back to CI as a **merge gate**: a pull request that makes tests worse fails a required check, while a test already broken on main doesn't block everyone.

For the release decision, ask the **Rovo agent** "Is Spring sale ready?" (a fix version or label). It checks every issue in the release and answers in plain words: which issues made tests worse, which are red only because of failures already on main, which are clean or untested, and an overall call, with the go/no-go left to you. The same agent answers "What tests are failing?" and "Which failures have no owner?", and drafts a Bug, creating it only after you confirm.

## How we built it

- **Forge only, no outside services.** A `jira:issuePanel` (UI Kit) shows the results; a `jira:adminPage` is the setup page; a `webtrigger` receives uploads; a `rovo:agent` with four `action` modules is the agent, including a release check that searches a fix version or label as the current user and reuses the issue panel's comparison for each issue. Reports are stored in Forge storage in the customer's own site; the app makes no outbound calls.
- **Comparison at the same commit.** Each pull request upload carries the target commit it was tested on. Test Impact compares against the target branch's run of that commit, so failures merged into main by other issues aren't attributed to this one.
- **Flaky detection from evidence.** Pull request runs repeat each test (3× in the demo CI). A test that both passed and failed in comparable runs is flaky; its pass rate is shown.
- **Security.** Uploads need a per-site token that a Jira admin makes on the setup page; only a fingerprint is stored, and it can be rotated at once. Web trigger answers are fixed JSON messages. Jira calls run as the current user, so Jira's permissions apply.
- **Real demo, not a mock.** The demo runs on a fork of Microsoft's open-source eShop reference app with its real Playwright suite in GitHub Actions, including a merge-gate job and pull request open/merge/close events.
- **Tested.** 60 unit tests cover the report parser, run comparison, release check, ownership and setup.

## Challenges we ran into

- **Choosing the right baseline.** Comparing with "latest main" blames a PR for anything merged after it branched. Using the exact commit the PR was tested on fixed that.
- **Forge storage limits on large suites.** Per-test history updates are batched.
- **CI drift.** The newest GitHub runner image wasn't supported by the Playwright version eShop uses, so the workflow pins its runner.
- **Testing the judges' path.** The install link was tested from a separate, non-contributor account on a fresh developer site, and the guide's sample uploads were run end to end there.

## Accomplishments that we're proud of

- The merge gate tells "you broke it" from "it was already broken", which is the question teams actually argue about.
- A judge can install it and see results in about five minutes without any CI (see [JUDGES.md](https://github.com/rajeshsatpathy1/test-impact-jira/blob/main/JUDGES.md)).

## What we learned

- **The baseline decides everything.** "Is it red?" is easy; "did *this* change make it red?" only has an answer if you compare against the exact commit the change was tested on. Getting that right mattered more than any clever flakiness math.
- **Forge can keep a whole product inside the customer's site.** Uploads, storage, the UI and the agent all run on Forge, so there is no server of ours to trust, run or secure.
- **Rovo actions work best when they return facts, not prose.** Small, typed actions over the app's own data let the agent answer a product owner's question in plain words without guessing, and leave the go/no-go call to them.
- **Flaky tests are an ownership problem.** Detecting a flaky test is the easy part; the hard part is deciding whose it is, so the app shows where a failure started and the pull request that probably caused it.

## What's next for Test Impact

- **Rerun only what failed** before upload, as Atlassian's own Flakinator does, so every verdict has more evidence for little CI time.
- **A flakiness score per test** from its history in Forge storage, so a rarely flaky test isn't blamed on the next change.
- **Spot unrelated failures early** when the target branch has no run at the same commit, using signals such as repeated error messages.
- **The verdict on boards and release pages.** Forge has no module for board cards or Jira's release page today; Rovo gives the release view until it does.
- More report formats (JUnit XML, so Jest, pytest and .NET suites work), and Bitbucket Pipelines and GitLab CI examples.
```

## Built with

```
forge
ui-kit
rovo
jira
javascript
node.js
playwright
github-actions
```

## Try it out links

```
https://github.com/rajeshsatpathy1/test-impact-jira
```

```
https://github.com/rajeshsatpathy1/test-impact-jira/blob/main/JUDGES.md
```

## Video demo link

```
https://youtu.be/33QJXhG1sLk
```

## Category

```
Apps for Software Teams
```

## Bonus prize

```
Best Agents (Rovo)
```

## Installation link

```
https://developer.atlassian.com/console/install/292e370f-1116-4ffd-aeab-0c3114e711b3?signature=AYABeNjkAR4xImtDf2hVSdPejyQAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBCktXCtNDTQCYljkChQH6tAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDHFmcAwpxw7g56uMngIBEIA7Jqds3iNvACdD8tgxgAqrkPGq2yxvK9HPuUaTo0ogUd4n7NNiyR6E9smA38Myf4RMOWs3B1ntNDL7wP0AB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgEXjLBJ5%2B35YTHRik%2Fqq3L7AAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMRJ0F6s%2FcZr3pMAvtAgEQgDsYQOvsd8o4rjvDRO4D8BUrNixAL45U44ecog6BMybDICGZ5bodTaC%2FVaeaVWfNzwlOf0kcJQsI8N2SPQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAdJSqs%2FtTkiDwsqevoS5oLAAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAyH%2FIqzW8NnpxkZEOgCARCAO9jgZe62lH9T8Cd0MsPx4GQLHvug%2FDvuN6Qhe9PIj8c4ICdzOOv%2FpEkAASkpfE9Zd%2B2aLP71XuuzMxwUAgAAAAAMAAAQAAAAAAAAAAAAAAAAABcaG78upUu7hW9bhxWEMKj%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADKJnGSVJ%2FtWUONzGS0ZIPVtTnqC8JQqTWaTc2Ti8G%2F3MYs%2Foe8L2CJMNMowBdA%2FAsyMq80rQ9vzPoGfq26H8BhR3R8%3D&product=jira
```

## Repository

```
https://github.com/rajeshsatpathy1/test-impact-jira
```

## How it meets the technical requirement

```
Test Impact is a Forge app (manifest.yml with jira:issuePanel, jira:adminPage, webtrigger, rovo:agent and action modules) that integrates Jira (issue panel, release search by fix version or label, Bug lookup and creation, issue links) and Rovo (an agent with four actions over the app's own data). It runs entirely on Forge: data is kept in Forge storage in the customer's site, and the app makes no outbound calls.
```

## Testing instructions for judges

```
1. Install from the installation link on a Jira Cloud site where you're an admin.
2. Follow JUDGES.md (https://github.com/rajeshsatpathy1/test-impact-jira/blob/main/JUDGES.md): copy the upload URL, make a token, run two curl commands that post sample reports, then open the issue's Test Impact panel. About 5 minutes; no CI needed.
3. The Rovo agent (including the release check) needs a site with Rovo. The free developer site has none, so the video shows it on a site that has Rovo. Everything else in the video works on the free site.
4. The install link stays live through judging. Please report problems on the repository's Issues page.
```

## Bonus prize write-up: Best Agents (Rovo)

```
The app ships a rovo:agent ("Test Impact") with four action modules that work on the app's own stored test results, all calling Jira as the current user:

- get-release-status: "Is Spring sale ready?" Finds the release's issues (fix version, else label) and returns each issue's verdict: made tests worse, red only from failures inherited from the target branch, clean, or untested. The agent turns it into a go/no-go summary and leaves the call to the user.
- list-failing-tests and get-test-failure: what is failing, where the failure started, the likely pull request, open Bugs that may already track it, and other tests with the same error.
- create-bug-for-test (CREATE): files a Bug only after the user confirms the draft in the chat, links it to the issue they're on and records it as the failure's owner. AI-written notes are marked as such in the Bug.

The agent's facts come only from these actions; its own reading of an error is labelled as an opinion.
```

## Third-party code and credits

```
The demo pipeline runs on a fork of Microsoft's open-source eShop reference app (MIT licence), with a few demo tests and a CI workflow added, as a realistic codebase to test. Test Impact itself does not include eShop code. Open-source npm dependencies are listed in package.json.
```
