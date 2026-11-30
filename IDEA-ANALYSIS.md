# Idea analysis (2026-11-29) — input to the idea decision

## What the hackathon rewards (from the official rules)
- Stage 1 pass/fail: fits the theme ("context") and really uses Forge/Atlassian APIs.
- Stage 2, 20% each: technical implementation (not a "shallow wrapper or single hardcoded demo path"), design (complete product, not a proof of concept), impact (specific real problem and audience), innovation, presentation (video shows it working end to end).
- Must be installable by judges via an install link, with setup instructions. Video < 5 min, public YouTube.
- Bonus ($1,500 x 6 each, stackable with a grand prize): Rovo agent/skill/action, `rovo:mcp`, Teamwork Graph, Marketplace submitted.
- No AI-use policy appears in the rules. Only IP rule: entry must be your original, solely owned work (contracting for technical help is allowed if the work is yours). Safe stance: use AI help, understand and own every line, write narration and text yourself.

## Existing flaky-test solutions and their gaps
| Solution | What it does | Gap relevant to a Jira-native app |
|---|---|---|
| [Trunk Flaky Tests](https://docs.trunk.io/flaky-tests/jira-integration) | Detects flaky tests, creates, reopens and closes Jira tickets automatically | Lives outside Jira; a paid external service and CI uploader; Jira is only a ticket sink |
| [Datadog Test Optimization](https://www.datadoghq.com/dg/software-delivery/flaky-tests/) | Flaky detection, can create Jira work items | Part of a large paid platform; no Jira-side view |
| [BuildPulse on Marketplace](https://marketplace.atlassian.com/apps/1234661/buildpulse-fix-flaky-tests-instantly-and-test-analytics) | Quarantine and track in Jira (Bitbucket-oriented, last release 2024) | Bitbucket/CI-centric, appears stale |
| Xray / Zephyr | Test management inside Jira; flaky is a flag per a vendor comparison | Manual test-case model, thin failure analysis, no clustering by error signature |
| Playwright Results for Jira (Marketplace, 7 installs, unsupported) | Shows Playwright results on issues, some flaky detection | Tiny, unsupported, per-issue display only |

(Sources are mostly vendor pages; treat comparisons as biased. Search results did not show a Rovo-agent-based flaky triage on Marketplace, but that was one search, not an exhaustive check.)

## The open gap
External tools know tests but not the work; Jira test apps know the work but not failure patterns. Nobody obviously links **failure signature -> flaky vs real regression -> the Jira issues/release it blocks** and lets you ask in natural language ("what is blocking release 2.4?"). That is the angle where Forge, Jira context and Rovo are a real fit rather than a wrapper.

## Risks for this idea
- Looks like a wrapper if it only shows seeded data. Must ingest real Playwright JSON (upload UI + web trigger for CI) and do real clustering.
- Rovo agent behavior can't be fully local-tested; budget time.
- Forge storage/runtime limits on large reports: store summaries, not raw traces.

## Alternatives (not recommended unless you prefer them)
- OpenAPI change-impact: strong on your skills, crowded space and weak Jira link.
- Release-readiness agent only: easy but thin technically; high "wrapper" risk.

## Recommendation
Keep flaky-test triage, framed as "release-blocker context inside Jira", targeting the Rovo agent bonus; treat MCP and Marketplace as optional. Needs your confirmation.
