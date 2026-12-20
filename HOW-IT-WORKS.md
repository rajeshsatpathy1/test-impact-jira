# How Test Impact works

One pull request, from CI to a release decision. The two PRs in the demo take the two branches at the end: PR #1 is blocked, PR #2 is not.

```mermaid
flowchart TD
  A["Developer opens a PR from branch ESHOP-1-..."] --> B["CI runs the Playwright tests<br/>(each test 3 times on a PR)"]
  B --> C["'Post report to Test Impact'<br/>uploads results + branch, PR, commit, base"]
  C --> D{"Upload accepted?<br/>(URL, token, report)"}
  D -- no --> X["test-and-report job fails<br/>(setup problem, not a verdict)"]
  D -- yes --> E["Run stored on issue ESHOP-1<br/>(issue key from branch or PR title)"]
  E --> F["Find the target branch's run<br/>at the same base commit"]
  F --> G["Compare test by test:<br/>stable / flaky / failing"]
  G --> H{"Did this PR make any test worse?"}
  H -- "yes: regression, newly flaky,<br/>new failing or new flaky" --> I["Verdict: introduced"]
  H -- "no: unchanged, fixed<br/>or already failing on target" --> J["Verdict: clean<br/>(failures are inherited)"]
  I --> K["test-impact-gate FAILS<br/>merge blocked (PR #1)"]
  J --> L["test-impact-gate PASSES<br/>even if the build is red (PR #2)"]
  I --> M["Jira issue panel:<br/>'Introduced by this issue' + Create bug"]
  J --> M
  M --> N["Rovo: 'Is spring-sale ready?'<br/>introduced / inherited / clean per issue"]
```

## The verdicts

| Target branch | This PR | Verdict | Counts as |
|---|---|---|---|
| stable | failing | regression | introduced |
| stable | flaky | newly flaky | introduced |
| no history | failing / flaky | new failing / new flaky | introduced |
| failing or flaky | stable | fixed | clean |
| same state | same state | unchanged | clean (inherited if failing) |

If the target branch has no run at the exact base commit, the panel falls back to the target's runs from before the issue started and says so.

Where it lives: the comparison rules are in [src/diff.js](src/diff.js), the CI side in the eShop fork's [test-impact.yml](https://github.com/rajeshsatpathy1/eShop/blob/main/.github/workflows/test-impact.yml), and the release check in [src/release.js](src/release.js).
