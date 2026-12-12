// Failure ownership (design piece F): helpers that decide who should own a test that fails on
// the target branch, and draft the Bug that gives it an owner.
// Pure functions only (no Forge imports), so the rules are unit tested with plain Node.

import { sameCommit } from './runmeta.js';

/** Test ids are short hex hashes made by the parser (see src/parsers). */
export const TEST_ID_PATTERN = /^[0-9a-f]{8,40}$/;

/** Label put on every Bug the app helps create; also used to find Bugs filed earlier. */
export const BUG_LABEL = 'test-impact';

/** KVS key that remembers which Jira issue owns a failing test. */
export function ownerKey(projectKey, testId) {
  return `owner:${projectKey}:${testId}`;
}

/** A run result counts as "bad" when every attempt failed or the test needed a retry to pass. */
const isBad = (status) => status === 'failed' || status === 'flaky';

/**
 * How long a test has been failing on the target branch.
 *
 * `runs` are that branch's baseline runs, each { runId, commit, startedAt, executions }.
 * Walks back from the newest run that ran the test while the result stays bad.
 * Returns null when the newest result is not bad (nothing to own). Otherwise:
 *   status:     newest bad status ('failed' or 'flaky')
 *   badRuns:    how many runs in a row were bad
 *   since:      the first run of that streak { runId, commit, startedAt }
 *   lastGood:   the run just before the streak, when the test passed there; null when the
 *               streak goes back as far as the history does ("failing since first seen")
 */
export function failureStreak(runs, testId) {
  const ordered = [...runs].sort((a, b) => String(a.startedAt).localeCompare(String(b.startedAt)));
  // Only runs that actually ran the test (not skipped) say anything about it.
  const results = [];
  for (const run of ordered) {
    const execution = (run.executions || []).find((e) => e.id === testId);
    if (execution && execution.s !== 'skipped') results.push({ run, status: execution.s });
  }
  if (results.length === 0 || !isBad(results.at(-1).status)) return null;

  let i = results.length - 1;
  while (i > 0 && isBad(results[i - 1].status)) i -= 1;
  const pick = ({ runId, commit, startedAt }) => ({ runId, commit: commit || null, startedAt });
  return {
    status: results.at(-1).status,
    badRuns: results.length - i,
    since: pick(results[i].run),
    lastGood: i > 0 ? pick(results[i - 1].run) : null,
  };
}

/**
 * Which merged pull request (if any) landed the commit where the failure started.
 * `prs` = [{ repo, pr, mergeCommit, ... }]. Only counts when we also saw the test pass just
 * before (a lastGood run); otherwise the failure may be older than the PR.
 */
export function landedBy(streak, prs) {
  if (!streak || !streak.lastGood || !streak.since.commit) return null;
  return prs.find((p) => p.mergeCommit && sameCommit(p.mergeCommit, streak.since.commit)) || null;
}

/** One plain sentence on where the failure came from, for the panel and the Bug. */
export function originSentence(streak, landed, branch) {
  const where = branch ? `on ${branch}` : 'on the target branch';
  if (!streak) return `Not failing ${where} right now.`;
  const sha = streak.since.commit ? streak.since.commit.slice(0, 7) : 'an unknown commit';
  if (!streak.lastGood) return `Failing ${where} since Test Impact first saw it (${streak.badRuns} run(s) in a row).`;
  if (landed) {
    const issues = (landed.issueKeys || []).join(', ');
    return `First failed ${where} at ${sha}, right after PR #${landed.pr}${issues ? ` (${issues})` : ''} landed.`;
  }
  return `First failed ${where} at ${sha}, which was not landed by any pull request Test Impact knows about.`;
}

// --- Atlassian Document Format (ADF) helpers: Jira descriptions must be ADF, not plain text. ---
const text = (value) => ({ type: 'text', text: String(value) });
const link = (value, href) => ({ type: 'text', text: String(value), marks: [{ type: 'link', attrs: { href } }] });
const paragraph = (...content) => ({ type: 'paragraph', content });
const bullet = (items) => ({
  type: 'bulletList',
  content: items.map((content) => ({ type: 'listItem', content: [paragraph(...content)] })),
});

/** Keep text short: Jira summaries allow 255 characters. */
const clip = (value, max) => (String(value).length > max ? `${String(value).slice(0, max - 1)}…` : String(value));

/**
 * The Bug draft shown in Jira's create dialog. The person can edit everything before creating.
 * info = { test: { title, file, repo, lastErrorMessage, lastErrorSignature },
 *          branch, streak, landed, sourceIssueKey, notes }
 * `notes` is optional free text from the Rovo agent; it is clipped and labelled as AI-written.
 */
export function bugDraft(info) {
  const { test, branch, streak, landed, sourceIssueKey } = info;
  const where = branch || 'the target branch';
  const summary = clip(`Test failing on ${where}: ${test.title}`, 255);

  const facts = [
    [text('Test: '), text(test.title)],
    [text('File: '), text(test.file || 'unknown')],
    [text('Repository: '), text(test.repo === 'default' ? 'not given by CI' : test.repo)],
    [text('Origin: '), text(originSentence(streak, landed, branch))],
  ];
  if (streak) facts.push([text('Bad runs in a row: '), text(streak.badRuns), text(` (latest: ${streak.status})`)]);
  if (landed && landed.prUrl) facts.push([text('Suspected change: '), link(`PR #${landed.pr}`, landed.prUrl)]);
  if (sourceIssueKey) facts.push([text('Seen from: '), text(sourceIssueKey)]);

  const content = [
    // The opening says what Test Impact actually saw: failing on the target branch (so no pull
    // request is blamed and it needs an owner), or only on changes (filed on purpose anyway).
    streak
      ? paragraph(text('Test Impact found this test failing on '), text(where),
        text('. Pull requests are not blamed for it, so it needs an owner.'))
      : paragraph(text('Test Impact found this test failing or flaky on changes, but not on '), text(where),
        text(' right now. This Bug was filed to track it separately.')),
    bullet(facts),
  ];
  // Optional notes written by the Rovo agent (its reading of the failure), marked as such so
  // readers know which part is the AI's interpretation and which part is recorded data.
  if (info.notes && String(info.notes).trim()) {
    content.push(paragraph(text('Notes from the Test Impact agent (AI, verify before acting):')));
    content.push(paragraph(text(clip(String(info.notes).trim(), 2000))));
  }
  const error = test.lastErrorMessage || test.lastErrorSignature;
  if (error) {
    content.push(paragraph(text('Latest error:')));
    content.push({ type: 'codeBlock', content: [text(clip(error, 2000))] });
  }
  return { summary, description: { version: 1, type: 'doc', content }, labels: [BUG_LABEL] };
}

/**
 * JQL that finds open Bugs the app (or a person) already filed for this test. Only letters,
 * digits and spaces of the title are kept: quotes, brackets and other search operators would
 * otherwise change the query or make Jira reject it.
 */
export function existingBugJql(projectKey, title) {
  const phrase = String(title).replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
  return `project = "${projectKey}" AND labels = "${BUG_LABEL}" AND statusCategory != Done AND text ~ "\\"${phrase}\\"" ORDER BY created DESC`;
}

/**
 * Find tests by what a person (or the Rovo agent) typed: an exact test id, or words from the
 * title (case ignored, every word must appear). Returns the matching tests, best first:
 * failing before flaky before stable.
 */
export function matchTests(tests, query) {
  const wanted = String(query || '').trim().toLowerCase();
  if (!wanted) return [];
  const exact = tests.filter((t) => t.testId === wanted);
  if (exact.length > 0) return exact;
  const words = wanted.split(/\s+/);
  const rank = { failing: 0, flaky: 1, stable: 2 };
  return tests
    .filter((t) => words.every((w) => String(t.title).toLowerCase().includes(w)))
    .sort((a, b) => (rank[a.verdict] ?? 3) - (rank[b.verdict] ?? 3));
}
