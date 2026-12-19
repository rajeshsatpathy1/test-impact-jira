# Codegeist 2026: context handoff (written 2026-11-29)

## Goal
Enter Atlassian's Codegeist 2026 hackathon (https://codegeist2026.devpost.com/) with a finished, polished Forge app. Purpose: a portfolio piece for a better job. Budget: about 5-6 h/week, about 18-20 hours total until the deadline.

**Deadline: Tue 2026-12-22, 12:00 pm Pacific.** Plan to submit by the evening of Dec 21.

## Flow
```mermaid
flowchart TD
  A["Read rules and resources"] --> B["Registered on Devpost"]
  B --> C["Forge CLI 14.2.0 installed"]
  C --> D["forge login + dev site provisioned"]
  D --> E["forge create: Jira issue panel"]
  E --> F["forge deploy to development"]
  F --> G["forge install --demo-site"]
  G --> H["NOW: confirm panel, lock idea, write spec"]
  H --> I["Wk2: core flow"]
  I --> J["Wk3: Rovo agent, polish"]
  J --> K["Dec 20-22: video and submit"]
  style G fill:#cfc
  style H fill:#ffd
```

## What is done
| Step | Result | Status |
|---|---|---|
| Registered on Devpost | By the user | done |
| Forge CLI | 14.2.0 (16.0.0 needs Node 22.23.4+, user has 22.12.0) | done |
| `forge login`, `forge site provision` | Dev site ready, lasts 90 days, one per person | done (by the user) |
| `forge create codegeist-app` (folder later renamed to `test-impact-jira`) | Jira issue panel, UI Kit (`render: native`), `nodejs24.x`; Developer Space created | done |
| `forge deploy` | Deployed to `development` | done |
| `forge install --demo-site` | Installed on the demo site (Jira) | done |
| Hello World panel visible on a Jira issue | Not checked by the assistant | not verified |

## Facts from the rules
- Must be a Forge app (manifest plus at least one module) that integrates Jira, Confluence, JSM, Bitbucket, Teamwork Graph or Rovo.
- Categories: Apps for Software Teams, Business Teams, Specialized Industries.
- Bonus prizes, $1,500 x 6 each, stackable with main prizes: Rovo agents (`rovo:agent`, `rovo:agentConnector`, or `rovo:skill`/`rovo:action`); Atlassian MCP (`rovo:mcp`); Teamwork Graph; Marketplace published or submitted.
- Submission: an installation link judges can use, a public YouTube demo under 5 minutes, chosen category and bonuses, and an explanation of how it meets the tech requirement.
- Judging, 20% each: technical implementation, design, potential impact, innovation, presentation. Penalizes "shallow wrapper or single hardcoded demo path".
- Judging runs Jan 5 to Feb 3, 2027; winners about Feb 15.

## Decisions
| Decision | Why |
|---|---|
| Codegeist over QNX, Relate by Neo4j, Cloud9 x JetBrains | Largest reachable pool, 3+ weeks left, rewards a complete product |
| Stay on Forge CLI 14.2.0 | 16.0.0 refused to run on Node 22.12.0; avoid changing system Node mid-project |
| Proposed idea: flaky-test triage for Jira (not yet confirmed) | Uses Playwright experience; can target agent and MCP bonus prizes |

Idea sketch: ingest Playwright JSON reports, cluster repeat failures, show them in a Jira issue panel, add a Rovo agent that answers "what is blocking this release?". Alternatives: OpenAPI change-impact checker; release-readiness agent.

## Schedule
| When | Work |
|---|---|
| Week 1 (to Dec 5) | Confirm panel, lock idea, one-page spec |
| Week 2 (Dec 6-12) | Core flow end to end on seeded data, no agent yet |
| Week 3 (Dec 13-19) | Rovo agent/action, optional `rovo:mcp`, empty states, clean-install test |
| Dec 20-22 | Video script and recording, submission text, install link tested from a second account, submit |

## Clean-install test of the install link (2026-12-14)
How it was tested: the developer had no second mailbox, so the test account was a Gmail `+` alias of the developer's own address. Atlassian treats it as a separate account, and it is not a contributor to the app. That account created a free Cloud Developer Bundle site (Jira and Confluence) and installed the app from the console installation link, the same path a judge takes. The account is also signed in on developer.atlassian.com, which keeps its own session separate from the site.

| Check | Result | Status |
|---|---|---|
| Install link as the non-contributor account | Site picker listed only the test site; "Installation successful" after about 1 minute | done |
| Consent screen | View Jira issue data, Create and manage issues, App Storage scope | done |
| Setup page (Jira settings > Apps > Test Impact) | Own upload URL, token "Not created", Make token button, CI step | done |
| Upload with no token | Refused: 401, message tells the admin where to make the token | done |
| Issue panel on a new issue (KAN-1) | Opens from the issue's apps button; empty state "Nothing linked to this issue yet" with setup hint | done |
| Rovo agent | The free developer site has no Rovo (no Ask Rovo button, /rovo returns 404); agent verified only on the Rovo-enabled demo site | not verified here |
| Make token, then the JUDGES.md no-CI path (2026-12-15) | Both sample uploads answered created; KAN-1 panel shows 1 new flaky test introduced, 4 unchanged, Create bug button, both runs listed | done |
| Rovo release check (`get-release-status`), 2026-12-19 | Deployed to development 4.5.0 and production 2.1.0; on the demo site "Is spring-sale ready?" lists ESHOP-1 as made tests worse (flaky catalog test), also red from the test failing on main, and offers to find an owner. Not checked on the test site (no Rovo) | done |

Seen during the test: the install page showed the app as "codegeist-app". Renamed to "Test Impact" in the developer console (Settings > General settings) on 2026-12-14; the install link is unchanged and now shows the new name. Avatar (`assets/avatar.png`, bug under a magnifier) and description were set in the console the same day; both show on the console Settings page. The install page does not show the avatar: its image request returns 403 from api.media.atlassian.com, so the spot is blank (not verified whether this clears later). The install page does not show the description at all. A simpler fallback avatar is in `assets/avatar-simple.png` (`scripts/make-avatar.py`).

## Full rules read (2026-12-19)

Read in the browser (Devpost blocks automated fetches). What matters for this entry:

- Deadline 2026-12-22 12:00 pm PT. Drafts can be saved and edited until then; no changes after.
- No rule about AI-assisted development. IP rule: the submission must be the entrant's original work,
  solely owned; outside technical help is allowed if the result is the entrant's work product and
  ideas. Winners are verified for their "role in the creation of the Submission".
- Open source is allowed if licences are followed and the entry builds on it. eShop is MIT and only
  the demo codebase; credited in the Devpost draft.
- The app "must function as depicted in the video": the Rovo parts need a Rovo site, so the judge
  instructions say so plainly.
- Video under 5 min, public on YouTube, no third-party trademarks or copyrighted music without
  permission. Keep logos incidental, no music.
- Bonus prizes need a write-up: Rovo agent write-up added to DEVPOST-DRAFT.md. One Grand Prize plus
  one Bonus Prize per submission at most.
- Judge instructions must cover every configuration step: JUDGES.md.
- Install link must work for judges (judging 2027-01-05 to 02-03): don't change distribution or
  break production until then.

## Working rules for the assistant
- The user does interactive and credential steps themselves (`forge login`, API tokens, consent prompts, `forge install`). Never type tokens.
- Do not register, submit, post or publish anything without the user's explicit go-ahead.
- Forge code is JavaScript/TypeScript (the user's strength is C#/.NET, Playwright, OpenAPI, Docker/K8s, ML). Keep scope small; cut features before cutting the demo video.
- The user writes the demo narration and submission text in their own words. Re-check the AI policy in the full rules first.
- Run long or interactive commands in the Terminal panel so the user can see and answer them.

## Where things are
| Item | Location |
|---|---|
| Forge app | `D:\TAMU_docs\5th_and_beyond\Projects\test-impact-jira` (`manifest.yml`, `src/frontend/index.jsx`, `src/resolvers/index.js`, `AGENTS.md`) |
| Longer plan | `D:\TAMU_docs\5th_and_beyond\Projects\codegeist-plan.md` |
| Rules / resources | https://codegeist2026.devpost.com/rules , /resources |

## Not verified / open
- Hello World panel not seen on a Jira issue yet.
- Rules fully read on 2026-12-19 (see "Full rules read").
- Idea not confirmed by the user.
- Forge Remote (non-JS backend) and Forge LLM pricing not checked.
- The Dec 26 open-source warm-up PR goal competes for the same hours; the user has not decided.
