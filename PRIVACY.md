# Test Impact for Jira: Privacy Policy

Last updated: December 13, 2026

Test Impact is a Forge app for Jira Cloud, built by an independent developer ("we"). It shows, on each Jira
issue, which automated tests the issue's code changes broke, fixed or made flaky. This policy explains
what the app stores, where, and for how long.

## Summary

- Everything the app stores lives in your Jira site's Forge app storage, hosted by Atlassian. We run no
  servers of our own and cannot read your site's data.
- The app stores test results that your CI sends. It does not store Atlassian account IDs, names or
  email addresses.
- The app makes no calls to services outside Atlassian, and we sell or share nothing.

## What the app stores

The app stores, in your site's Forge storage:

| Data | Where it comes from | Why |
|---|---|---|
| Test results: test ids and titles, pass/fail/flaky outcome, attempt counts, a short error message (up to 500 characters) | The Playwright report your CI uploads | To compare an issue's test runs with the target branch |
| Run details: repository, branch, commit, pull request number, title and URL, target branch, run time | The upload request from your CI | To link runs to Jira issues and find the right baseline |
| Jira issue keys | Branch names, pull request titles, and the issue a user is viewing | To show results on the right issue |
| Failure owners: the key and id of the Jira issue that owns a failing test, and when it was linked | A user choosing or creating a Bug in the app | To show who owns a failure |
| Upload token: a SHA-256 hash of the token and the date it was made (never the token itself) | A Jira admin on the setup page | To check uploads from your CI |

Test titles, error messages, branch names and pull request titles are written by your team. If your team
puts personal information in them, the app stores it as part of the report.

## What the app does not store

- Atlassian account IDs, user names, email addresses or profile data.
- Source code or full CI logs. Only the fields above are kept from each report.
- The upload token in readable form.

## Jira data the app reads and writes

The app calls Jira's REST API **as the signed-in user**, so Jira's own permissions apply. It reads issue
details to find existing Bugs, the Bug issue type and the project of an issue, and checks whether the
user of the setup page is a Jira admin. When a user asks it to, it creates a Bug and links it to the
current issue. These are normal Jira issues stored by Jira, not by the app.

## Rovo agent (AI)

The app includes an optional Rovo agent. When a user chats with it, the agent reads the app's test data
through the app's actions, and Atlassian Rovo processes the conversation under Atlassian's own terms and
privacy policy. The agent creates a Bug only after the user confirms. Text it writes into a Bug is
marked as AI-written.

## Where data is stored and who can see it

- Data is stored in Forge-hosted storage in your site's data residency location, managed by Atlassian.
- Anyone who can view an issue in your site can see the app's results for that issue.
- App logs hold only outcomes, ids and counts. They contain no repository names, issue keys or test
  titles.

## Retention and deletion

- Data stays in your site's app storage while the app is installed.
- When the app is uninstalled, Atlassian deletes the app's storage after its standard retention period
  (currently 28 days).
- A Jira admin can replace the upload token at any time on the setup page. The old token stops working
  at once.

## Changes

If this policy changes, we will update this page and its date.

## Contact

Questions about privacy: open an issue at
https://github.com/rajeshsatpathy1/test-impact-jira/issues
