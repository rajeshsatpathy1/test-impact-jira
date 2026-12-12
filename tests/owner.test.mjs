import { test } from 'node:test';
import assert from 'node:assert/strict';
import { failureStreak, landedBy, originSentence, bugDraft, existingBugJql, ownerKey, matchTests } from '../src/owner.js';

// Baseline runs of main, oldest first. Test 'abc123ef' passes, then breaks at commit c3.
const run = (n, status, commit = `c${n}aaaaaaa`) => ({
  runId: `r${n}`,
  commit,
  startedAt: `2026-12-0${n}T00:00:00Z`,
  executions: status ? [{ id: 'abc123ef', s: status }] : [],
});

test('failureStreak finds where the current bad streak started', () => {
  const streak = failureStreak([run(1, 'passed'), run(2, 'passed'), run(3, 'failed'), run(4, 'failed')], 'abc123ef');
  assert.equal(streak.status, 'failed');
  assert.equal(streak.badRuns, 2);
  assert.equal(streak.since.runId, 'r3');
  assert.equal(streak.lastGood.runId, 'r2');
});

test('failureStreak ignores input order and runs that skipped or lacked the test', () => {
  const streak = failureStreak([run(4, 'failed'), run(3, 'skipped'), run(2, 'flaky'), run(1, 'passed'), run(5, null)], 'abc123ef');
  assert.equal(streak.badRuns, 2);
  assert.equal(streak.since.runId, 'r2');
  assert.equal(streak.status, 'failed');
});

test('failureStreak returns null when the newest result passed', () => {
  assert.equal(failureStreak([run(1, 'failed'), run(2, 'passed')], 'abc123ef'), null);
  assert.equal(failureStreak([], 'abc123ef'), null);
});

test('failureStreak has no lastGood when it failed in every run seen', () => {
  const streak = failureStreak([run(1, 'failed'), run(2, 'failed')], 'abc123ef');
  assert.equal(streak.lastGood, null);
  assert.equal(streak.since.runId, 'r1');
});

test('landedBy matches the merge commit of the run where the failure started', () => {
  const streak = failureStreak([run(1, 'passed'), run(2, 'failed', 'deadbeef1234')], 'abc123ef');
  const prs = [{ repo: 'me/shop', pr: 7, mergeCommit: 'deadbeef1234567890' }, { repo: 'me/shop', pr: 8, mergeCommit: 'aaaaaaa' }];
  assert.equal(landedBy(streak, prs).pr, 7);
});

test('landedBy blames nobody when the failure may be older than the history', () => {
  const streak = failureStreak([run(1, 'failed', 'deadbeef1234')], 'abc123ef');
  assert.equal(landedBy(streak, [{ pr: 7, mergeCommit: 'deadbeef1234' }]), null);
});

test('originSentence covers each case', () => {
  const broke = failureStreak([run(1, 'passed'), run(2, 'failed', '10a9c74ffff')], 'abc123ef');
  assert.match(originSentence(broke, null, 'main'), /at 10a9c74, which was not landed by any pull request/);
  assert.match(originSentence(broke, { pr: 3, issueKeys: ['ESHOP-2'] }, 'main'), /right after PR #3 \(ESHOP-2\) landed/);
  assert.match(originSentence(failureStreak([run(1, 'failed')], 'abc123ef'), null, 'main'), /since Test Impact first saw it/);
  assert.equal(originSentence(null, null, 'main'), 'Not failing on main right now.');
});

test('bugDraft builds a labelled summary and an ADF description', () => {
  const streak = failureStreak([run(1, 'passed'), run(2, 'failed')], 'abc123ef');
  const draft = bugDraft({
    test: { title: 'Home page shows the banner', file: 'e2e/a.spec.ts', repo: 'me/shop', lastErrorMessage: 'Timed out' },
    branch: 'main', streak, landed: null, sourceIssueKey: 'ESHOP-1',
  });
  assert.equal(draft.summary, 'Test failing on main: Home page shows the banner');
  assert.deepEqual(draft.labels, ['test-impact']);
  assert.equal(draft.description.type, 'doc');
  assert.ok(JSON.stringify(draft.description).includes('Timed out'));
  assert.ok(JSON.stringify(draft.description).includes('ESHOP-1'));
});

test('bugDraft keeps the summary within 255 characters', () => {
  const draft = bugDraft({ test: { title: 'x'.repeat(400) }, branch: 'main', streak: null, landed: null });
  assert.equal(draft.summary.length, 255);
});

test('existingBugJql strips characters that could change the query', () => {
  const jql = existingBugJql('ESHOP', 'Home "page" [injected] OR x = y\\');
  assert.equal(jql, 'project = "ESHOP" AND labels = "test-impact" AND statusCategory != Done AND text ~ "\\"Home page injected OR x y\\"" ORDER BY created DESC');
});

test('ownerKey', () => {
  assert.equal(ownerKey('ESHOP', 'abc123ef'), 'owner:ESHOP:abc123ef');
});

test('bugDraft adds agent notes, labelled as AI-written', () => {
  const draft = bugDraft({ test: { title: 'T' }, branch: 'main', streak: null, landed: null, notes: 'Looks like a missing heading.' });
  const json = JSON.stringify(draft.description);
  assert.ok(json.includes('Notes from the Test Impact agent (AI, verify before acting):'));
  assert.ok(json.includes('Looks like a missing heading.'));
  const plain = JSON.stringify(bugDraft({ test: { title: 'T' }, branch: 'main', streak: null, landed: null }).description);
  assert.ok(!plain.includes('Notes from'));
});

test('matchTests finds by id or by every title word, failing first', () => {
  const tests = [
    { testId: 'aaaa1111', title: 'Browse Items [injected-flaky]', verdict: 'flaky' },
    { testId: 'bbbb2222', title: 'Home page shows the seasonal banner', verdict: 'failing' },
    { testId: 'cccc3333', title: 'Browse Items', verdict: 'stable' },
  ];
  assert.deepEqual(matchTests(tests, 'bbbb2222').map((t) => t.testId), ['bbbb2222']);
  assert.deepEqual(matchTests(tests, 'browse items').map((t) => t.testId), ['aaaa1111', 'cccc3333']);
  assert.deepEqual(matchTests(tests, 'SEASONAL banner').map((t) => t.testId), ['bbbb2222']);
  assert.deepEqual(matchTests(tests, '  '), []);
});

test('bugDraft opening matches what Test Impact saw', () => {
  const broke = failureStreak([run(1, 'passed'), run(2, 'failed')], 'abc123ef');
  const onMain = JSON.stringify(bugDraft({ test: { title: 'T' }, branch: 'main', streak: broke, landed: null }).description);
  assert.ok(onMain.includes('Test Impact found this test failing on '));
  const onChanges = JSON.stringify(bugDraft({ test: { title: 'T' }, branch: 'main', streak: null, landed: null }).description);
  assert.ok(onChanges.includes('failing or flaky on changes, but not on '));
  assert.ok(!onChanges.includes('Pull requests are not blamed'));
});
