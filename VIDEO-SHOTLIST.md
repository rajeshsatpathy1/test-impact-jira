# Demo video shot list

Target: **about 3:45**, hard limit under 5:00 (public YouTube, as the rules require).
Story: sell the **decision** first (product owner / release manager), then show **how it works**.
Background and sources: [USE-CASE.md](USE-CASE.md).

Record at 1920×1080, browser zoom 110–125%. Sign in to the demo site with the main account (the one
with Rovo). Close other tabs, hide bookmarks.

## Before recording (dry run, 20 min)

- [ ] Release to ask about: ESHOP-1 has the label `spring-sale` and fix version `1.1`. For a nicer
      name on camera, rename version 1.1 to "Spring sale" (Releases page), or just ask about
      `spring-sale`. Remove the label after recording if you don't want it.
- [ ] Start a fresh Rovo chat with the Test Impact agent before the take; ask "Is spring-sale ready?"
      once in a throwaway chat so the recorded answer isn't a cold start. The answer should say
      1 issue made tests worse (ESHOP-1's flaky catalog test), also red because of the test already
      failing on main, and offer to find an owner.
- [ ] Open ESHOP-1 and check that the Test Impact panel shows PR #1 (flaky test introduced) and PR #2
      (clean; the main-branch failure listed as not caused by this issue). Adjust the lines below to
      the exact wording on screen.
- [ ] PR #1 and PR #2 checks on GitHub: PR #1 `test-impact-gate` failed, PR #2 passed.
- [ ] Ask Rovo the prompts once, so the take on camera isn't a cold start.
- [ ] Have the setup page (Jira settings > Apps > Test Impact) open. **Don't press Make token on
      camera**: it replaces the token the eShop CI uses.
- [ ] One simple diagram slide for shot 7 (CI → upload → compare at same commit → verdict → Jira panel
      / PR gate / Rovo).

## Act 1 — The hook (0:00–0:35)

| # | Time | Screen | Say (roughly) |
|---|---|---|---|
| 1 | 0:00–0:15 | Board or release list, ESHOP-1 in the release, a red CI check on its PR | "It's release day. The product owner has to decide what ships. This feature's build is red. Ship it, or cut it? Red only says *something* failed, not whether *this* change broke it." |
| 2 | 0:15–0:35 | Rovo, Test Impact agent: type "Is spring-sale ready?" → answer with the table | "So just ask. Test Impact checks every issue in the release: this one made a catalog test flaky, so it's not ready. And it's also red because of a test that already fails on main, which isn't this issue's fault. The call stays yours, but now it's an informed one." |

## Act 2 — The product, from the decision-maker's seat (0:35–2:10)

| # | Time | Screen | Say (roughly) |
|---|---|---|---|
| 3 | 0:35–1:10 | ESHOP-1 → Test Impact panel, PR #2 part: failing test listed as *not caused by this issue* | "Open the issue for the detail. This change has a failing test, but that test already failed on main at the same commit. It isn't this issue's fault, so it's not a reason to cut the feature." |
| 4 | 1:10–1:35 | Panel, PR #1 part: verdict **introduced**, test marked flaky with pass rate | "This change is different. It made the catalog page test flaky: it failed in some of its repeats. That's a real risk, and it's this issue's to fix before it ships." |
| 5 | 1:35–1:55 | Panel → Needs attention → owner / **Create bug** draft (stop before creating, or show an existing owner like ESHOP-2) | "Every failure needs an owner. Test Impact shows where it started and the pull request that probably caused it, finds the Bug that already tracks it, or drafts one. Nothing is filed until you confirm." |
| 6 | 1:55–2:10 | Back in Rovo: click "find an owner" for the unowned failure (stop at the draft) | "Back in Rovo, the same agent picks up the unowned failure and drafts its Bug, again only filed when you say yes." |

## Act 3 — How it works (2:10–3:25)

| # | Time | Screen | Say (roughly) |
|---|---|---|---|
| 7 | 2:10–2:40 | Diagram slide | "Under the hood: your CI posts each Playwright report to the app. Branch and PR names carry the issue key, so each run is linked to its issue. A pull request is compared with the target branch's run of the exact commit it was tested on. That's how it tells *introduced* from *inherited*. PRs repeat each test, so flaky has evidence behind it." |
| 8 | 2:40–3:00 | GitHub PR #1 checks (gate failed) next to PR #2 (gate passed) | "The same verdict is a merge gate. PR 1 made a test flaky, so it can't merge. PR 2 is red too, but it inherited the failure, so it isn't blocked." |
| 9 | 3:00–3:25 | Setup page, then `test-impact.yml` upload step | "Setup is one page for a Jira admin: an upload URL and a token shown once. Add one step to CI. It runs entirely on Forge: data stays in your Jira site, and the app calls nothing outside Atlassian." |

## Act 4 — Close (3:25–3:45)

| # | Time | Screen | Say (roughly) |
|---|---|---|---|
| 10 | 3:25–3:45 | Back to the release page / issue, then end card: name, repo URL, "Try it in 5 minutes: JUDGES.md" | "Test results, turned into release decisions, in Jira. Test Impact." |

## Notes

- Talk over silent screen capture, or record voice separately; one take per shot is easier to fix.
- Keep claims to what's on screen. The release roll-up is the Rovo answer; there's no release page
  or board view (Forge has no module for those), so don't imply one.
- Blur the address bar if you don't want the demo site name public.
- After recording: revert the fork's demo state (broken test on main, PR #2, ESHOP-2, ESHOP-3).
