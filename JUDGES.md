# Trying Test Impact (judges' guide)

Test Impact shows, on each Jira issue, which Playwright tests that issue's branch or pull request
**broke**, **fixed** or **made flaky**, compared with the target branch. Your CI uploads the test
reports. This guide gets you from install to a filled-in issue panel in about 10 minutes, with or
without a CI pipeline of your own.

The demo video shows the full flow on a real repository (a fork of .NET eShop with GitHub Actions).

## 1. Install (2 minutes)

1. Open the **installation link** from the Devpost submission while signed in to Atlassian.
2. Select **Get app**, choose your Jira site (you must be its admin) and select **Install**. It takes
   about a minute.
3. If your site has no Jira project yet, create one (any template). This guide calls its key `KEY`;
   use your own, for example `KAN`.
4. Create one issue in that project. This guide assumes it is `KEY-1`.

The app asks for: read Jira issues, create and manage issues (to link a Bug), and app storage (test
results are stored in your site only).

## 2. Set up (2 minutes)

1. Go to **Jira settings (gear) > Apps > Test Impact**.
2. Copy the **upload URL** (step 1 on the page).
3. Select **Make token** and copy the token right away. It is shown only once. Uploads are refused
   until a token exists.

## 3a. Quick try, no CI needed (5 minutes)

Post two sample reports with `curl` (macOS, Linux, or Git Bash/WSL on Windows): one run of the
target branch `main`, then one run of the issue's branch. The branch name starts with the issue key,
which is how Test Impact links the run to `KEY-1`.

```bash
URL='<upload URL>'
TOKEN='<token>'
KEY='KAN'          # your project key
RAW=https://raw.githubusercontent.com/rajeshsatpathy1/test-impact-jira/main/samples
curl -sLo main-run.json   "$RAW/eshop-playwright-run1.json"
curl -sLo branch-run.json "$RAW/eshop-playwright-flaky-repeat6.json"

# Target branch run at commit 1111111
curl -X POST "$URL/playwright?project=$KEY&branch=main&commit=1111111&repo=demo/shop" \
  -H "Content-Type: application/json" -H "X-Test-Impact-Token: $TOKEN" \
  --data-binary @main-run.json

# Issue branch run, based on that commit (tests repeated 6 times)
curl -X POST "$URL/playwright?project=$KEY&branch=$KEY-1-try-it&commit=2222222&base=1111111&repo=demo/shop" \
  -H "Content-Type: application/json" -H "X-Test-Impact-Token: $TOKEN" \
  --data-binary @branch-run.json
```

The first call answers `{"status":"created"}`; the second adds `"verdict":"introduced"`. Then open
`KEY-1`, select the **apps button** next to the issue title and choose **Test Impact**. The panel
compares the branch with `main` at the same commit:

- **Introduced by this issue:** one test, *Browse Items under slow client render*, marked
  **new, flaky** (not run on `main`, flaky in 6 attempts on the branch); 4 tests unchanged.
- **Needs attention:** the same test with its flake score and a **Create bug** button (see step 4).
- **Recent runs:** the `main` baseline run and the `KEY-1-try-it` run. Their times come from the
  sample reports, so they show a date in November 2026.

To start over: `curl -X POST "$URL/reset?project=$KEY" -H "X-Test-Impact-Token: $TOKEN"`.

## 3b. With your own CI (GitHub Actions)

1. In your repository, add two secrets: `TEST_IMPACT_URL` (the upload URL) and `INGEST_TOKEN` (the
   token).
2. Run Playwright with the JSON reporter:
   `reporter: [['json', { outputFile: 'playwright-report/results.json' }]]`.
3. Add the upload step shown on the setup page after your tests, with your project key in place of
   `PROJECTKEY`.
4. Push a branch named after an issue, like `KEY-1-fix-cart`, and open a pull request.

The full workflow, with the merge gate (a required check that fails when a pull request introduces a
failure) and pull request events, is
[`test-impact.yml`](https://github.com/rajeshsatpathy1/eShop/blob/main/.github/workflows/test-impact.yml)
in the demo repository. The upload API is described in the [README](README.md#upload-api).

## 4. Give a failure an owner

On the panel, a failing test without an owner offers **Create bug**: Test Impact finds where the
failure started, prefills a Bug draft, and links the Bug to the issue you're on. The Bug owns the
failure until it is done.

## 5. Rovo agent

The **Test Impact** agent needs a Jira site with **Rovo** turned on. The free Cloud Developer site
does not include Rovo; on such a site the panel and setup page work, but the agent can't be opened.
The demo video shows the agent.

On a Rovo site: open **Rovo chat**, pick the **Test Impact** agent and try:

- "What tests are failing?"
- "Which failures have no owner?"
- "Help me file a Bug for a failing test": the agent drafts the Bug and creates it only after you
  confirm.

## Help

Questions or problems: [GitHub Issues](https://github.com/rajeshsatpathy1/test-impact-jira/issues).
Privacy: [PRIVACY.md](PRIVACY.md). Terms: [TERMS.md](TERMS.md).
