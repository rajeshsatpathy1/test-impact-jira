# Screenshots

Test Impact running on a real Jira site, with CI from a fork of Microsoft's eShop app.
The release is `spring-sale` (fix version 1.1), and the issue is ESHOP-1.

## 1. Rovo release check

Asking the Test Impact agent "Is spring-sale ready to ship?". ESHOP-1 made a test flaky
(**introduced**). It is also red because of a test that already fails on main, which is not this
issue's doing. The go/no-go call stays with the person asking.

![Rovo release check](01-rovo-release-check.jpg)

## 2. Jira issue panel

The Test Impact panel on ESHOP-1. PR #1 **introduced** a flaky test. PR #2 introduced nothing: its
failing test already fails on main. Needs attention lists each failing test with its flake score
and owner.

![Jira issue panel](02-jira-issue-panel.jpg)

## 3. Give a failure an owner

For a failing test with no owner, Test Impact says whether it fails on the target branch and
offers to let the issue own it, ask Rovo, or create a Bug from a prefilled draft. Nothing is filed
until you confirm.

![Give this failure an owner](03-give-failure-an-owner.jpg)

## 4. Merge gate: PR #1 blocked

PR #1 made a test flaky, so `test-impact-gate` fails and the pull request can't merge.

![PR #1 merge gate failed](04-pr1-merge-gate-failed.jpg)

## 5. Merge gate: PR #2 not blocked

PR #2's tests are red too, but only from a failure inherited from main, so `test-impact-gate`
passes.

![PR #2 merge gate passed](05-pr2-merge-gate-passed.jpg)

## 6. CI workflow

The GitHub Actions workflow that runs the Playwright tests and posts each report to Test Impact.

![CI workflow file](06-ci-workflow-file.jpg)
