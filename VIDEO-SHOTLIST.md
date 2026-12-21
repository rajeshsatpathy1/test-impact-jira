# Demo video shot list

Target: **3:55**, hard limit under 5:00 (public YouTube, as the rules require).
Story: sell the **decision** first (product owner / release manager), then show **how it works**.
Background and sources: [USE-CASE.md](USE-CASE.md).

The slides (cover, problem, how it works, built on Forge, what's next, close) are a deck in your Claude artifacts:
"Test Impact demo video slides". Each slide's speaker notes hold its time and lines. Its last slide is
a hidden run of show (this page's table), which doesn't appear when you present.

Record at 1920×1080, browser zoom 110–125%. Sign in to the demo site with the main account (the one
with Rovo). Close other tabs, hide bookmarks.

## Tabs to keep open, left to right

Open these in one browser window, in this order, so Ctrl+Tab walks through the video:

- **A · Slide deck** in Present mode (slides 1–2, then 3, then 4–6).
- **B · ESHOP-1 on the demo site**, Rovo panel open with the **Test Impact** agent in a new chat.
  The issue's Test Impact panel is on the same page; scroll down to it.
- **C · PR #1 checks:** https://github.com/rajeshsatpathy1/eShop/pull/1/checks (gate failed).
- **D · PR #2 checks:** https://github.com/rajeshsatpathy1/eShop/pull/2/checks (gate passed).
- **E · Setup page** on the demo site: Jira settings › Apps › Test Impact. **Don't press Make token.**
- **F · Workflow file:** https://github.com/rajeshsatpathy1/eShop/blob/main/.github/workflows/test-impact.yml,
  scrolled to the "Post report to Test Impact" step.

## Before recording (dry run, 20 min)

- [ ] Release to ask about: ESHOP-1 has the label `spring-sale` and fix version `1.1`. For a nicer
      name on camera, rename version 1.1 to "Spring sale" (Releases page), or just ask about
      `spring-sale`. Remove the label after recording if you don't want it.
- [ ] Ask "Is spring-sale ready?" once in a throwaway Rovo chat so the recorded answer isn't a cold
      start. It should say 1 issue made tests worse (ESHOP-1's flaky catalog test), also red because
      of the test already failing on main, and offer to find an owner. Then start a new chat for the take.
- [ ] Check ESHOP-1's panel shows PR #1 (flaky test introduced) and PR #2 (nothing introduced; the
      main-branch failure shown as already failing). Adjust the lines below to the wording on screen.
- [ ] Check tabs C and D: PR #1 `test-impact-gate` failed, PR #2 passed.
- [ ] Rehearse once with a timer against the table below.

## Run of show

| # | Time | Tab | Screen | Say (roughly) |
|---|---|---|---|---|
| 1 | 0:00–0:05 | A | Slide 1, cover | (optional) "This is Test Impact for Jira." |
| 2 | 0:05–0:15 | A | Slide 2, release-day problem | "It's release day. The product owner has to decide what ships. This feature's build is red. Ship it, or cut it? Red only says *something* failed, not whether *this* change broke it." |
| 3 | 0:15–0:35 | B | Rovo: type "Is spring-sale ready?", show the answer | "So just ask. Test Impact checks every issue in the release: this one made a catalog test flaky, so it's not ready. It's also red because of a test that already fails on main, which isn't this issue's fault. The call stays yours, but now it's an informed one." |
| 4 | 0:35–1:10 | B | Panel, PR #2 part: failing test already failing on main | "Open the issue for the detail. This change has a failing test, but that test already failed on main at the same commit. It isn't this issue's fault, so it's not a reason to cut the feature." |
| 5 | 1:10–1:35 | B | Panel, PR #1 part: verdict **introduced**, test flaky | "This change is different. It made the catalog page test flaky: it failed in some of its repeats. That's a real risk, and it's this issue's to fix before it ships." |
| 6 | 1:35–1:55 | B | Needs attention → owner / **Create bug** draft (don't create) | "Every failure needs an owner. Test Impact shows where it started and the pull request that probably caused it, finds the Bug that already tracks it, or drafts one. Nothing is filed until you confirm." |
| 7 | 1:55–2:10 | B | Rovo: "find an owner" for the unowned failure, stop at the draft | "The same agent picks up the unowned failure and drafts its Bug, again only filed when you say yes." |
| 8 | 2:10–2:40 | A | Slide 3, how it works | "Under the hood: your CI posts each Playwright report to the app. Branch and PR names carry the issue key, so each run is linked to its issue. A pull request is compared with the target branch's run of the exact commit it was tested on. That's how it tells *introduced* from *inherited*. PRs repeat each test, so flaky has evidence behind it." |
| 9 | 2:40–3:00 | C, D | PR #1 checks (gate failed), then PR #2 (gate passed) | "The same verdict is a merge gate. PR 1 made a test flaky, so it can't merge. PR 2 is red too, but it inherited the failure, so it isn't blocked." |
| 10 | 3:00–3:20 | E, F | Setup page, then the workflow's upload step | "Setup is one page for a Jira admin: an upload URL and a token shown once. Then one step in CI." |
| 11 | 3:20–3:30 | A | Slide 4, built on Forge | "It runs entirely on Forge: data stays in your Jira site, and the app calls nothing outside Atlassian. Jira's own permissions apply, and nothing is filed without your yes." |
| 12 | 3:30–3:40 | A | Slide 5, what's next | "Next: rerun only what failed for more evidence, score flakiness from each test's history like Atlassian's own Flakinator, flag unrelated failures early. Today Rovo gives the release view; once Forge opens boards and release pages, the verdict goes there too." |
| 13 | 3:40–3:55 | A | Slide 6, close | "Test results, turned into release decisions, in Jira. That's Test Impact. You can try it in five minutes with the guide in the repo." Hold two seconds, then stop. |

Slides: about 1:20 of the 3:55. Live screens: about 2:35.

## Notes

- Talk over silent screen capture, or record voice separately; one take per shot is easier to fix.
  No music (the rules forbid copyrighted music without permission).
- Keep claims to what's on screen. The release roll-up is the Rovo answer; there's no release page
  or board view (Forge has no module for those), so don't imply one.
- Blur the address bar if you don't want the demo site name public.
- After recording: revert the fork's demo state (broken test on main, PR #2, ESHOP-2, ESHOP-3).
