import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveIssueKey, isBaselineRun, compactExecution, chunk, cleanText,
  cleanRepo, repoSlug, cleanBase, sameCommit, scopeTestId, DEFAULT_REPO, hasTestResults,
  resolveIssueKeys, cleanPr, cleanUrl, branchSlug, cleanPrState,
} from '../src/runmeta.js';

test('issue key comes from the branch name', () => {
  assert.deepEqual(resolveIssueKey({ projectKey: 'ESHOP', branch: 'ESHOP-12-fix-cart' }), { issueKey: 'ESHOP-12' });
  assert.deepEqual(resolveIssueKey({ projectKey: 'ESHOP', branch: 'feature/eshop-7-slow-render' }), { issueKey: 'ESHOP-7' });
  assert.deepEqual(resolveIssueKey({ projectKey: 'ESHOP', branch: 'main' }), { issueKey: null });
  // Other projects' keys and partial matches are ignored.
  assert.deepEqual(resolveIssueKey({ projectKey: 'ESHOP', branch: 'PLAT-3-thing' }), { issueKey: null });
  assert.deepEqual(resolveIssueKey({ projectKey: 'SHOP', branch: 'ESHOP-3' }), { issueKey: null });
});

test('explicit issue wins and must belong to the project', () => {
  assert.deepEqual(resolveIssueKey({ projectKey: 'ESHOP', issue: 'eshop-4', branch: 'ESHOP-9-x' }), { issueKey: 'ESHOP-4' });
  assert.deepEqual(resolveIssueKey({ projectKey: 'ESHOP', issue: 'PLAT-4' }), { error: 'bad-issue' });
  assert.deepEqual(resolveIssueKey({ projectKey: 'ESHOP', issue: 'ESHOP-0' }), { error: 'bad-issue' });
});

test('baseline: default branches unless overridden or tied to an issue', () => {
  assert.equal(isBaselineRun({ branch: 'main', issueKey: null }), true);
  assert.equal(isBaselineRun({ branch: 'ESHOP-1-x', issueKey: 'ESHOP-1' }), false);
  assert.equal(isBaselineRun({ branch: 'local', issueKey: null }), false);
  assert.equal(isBaselineRun({ baseline: 'true', branch: 'release/1.1', issueKey: null }), true);
  assert.equal(isBaselineRun({ baseline: 'false', branch: 'main', issueKey: null }), false);
});

test('compact execution keeps only what the diff needs', () => {
  const c = compactExecution({ testId: 'abc', title: 'T', file: 'f', status: 'flaky', retries: 1, durationMs: 9, errorSignature: 'sig', repeats: 3 });
  assert.deepEqual(c, { id: 'abc', s: 'flaky', r: 1, d: 9, e: 'sig', n: 3 });
  // Reports without --repeat-each count as one attempt.
  assert.equal(compactExecution({ testId: 'x', status: 'passed' }).n, 1);
});

test('chunk splits into KVS batch sizes', () => {
  assert.deepEqual(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.equal(chunk(Array.from({ length: 60 }, (_, i) => i)).length, 3);
});

test('cleanText trims and caps length', () => {
  assert.equal(cleanText('  main '), 'main');
  assert.equal(cleanText(''), null);
  assert.equal(cleanText('x'.repeat(500)).length, 200);
});

test('repo parameter: optional, lower-cased, owner/name or name only', () => {
  assert.deepEqual(cleanRepo(undefined), { repo: DEFAULT_REPO });
  assert.deepEqual(cleanRepo(' Me/eShop '), { repo: 'me/eshop' });
  assert.deepEqual(cleanRepo('web-ui'), { repo: 'web-ui' });
  assert.deepEqual(cleanRepo('a/b/c'), { error: 'bad-repo' });
  assert.deepEqual(cleanRepo('me/shop:1'), { error: 'bad-repo' });
  assert.equal(repoSlug('me/eshop'), 'me#eshop'); // storage keys cannot contain "/"
});

test('base parameter and commit matching', () => {
  assert.deepEqual(cleanBase(''), { base: null });
  assert.deepEqual(cleanBase('ABCDEF1'), { base: 'abcdef1' });
  assert.deepEqual(cleanBase('abc'), { error: 'bad-base' });
  assert.deepEqual(cleanBase('not-a-sha'), { error: 'bad-base' });
  assert.equal(sameCommit('abcdef1', 'ABCDEF1234567'), true);
  assert.equal(sameCommit('abcdef1', 'abcdef2'), false);
  assert.equal(sameCommit('abc', 'abcdef1'), false); // too short to trust
  assert.equal(sameCommit(null, 'abcdef1'), false);
});

test('test ids: plain for the default repo, repo-specific otherwise', () => {
  assert.equal(scopeTestId('0123456789ab', DEFAULT_REPO), '0123456789ab');
  const a = scopeTestId('0123456789ab', 'me/api');
  const b = scopeTestId('0123456789ab', 'me/web');
  assert.notEqual(a, b);
  assert.equal(a.length, 12);
  assert.equal(scopeTestId('0123456789ab', 'me/api'), a); // stable
});

test('a report counts only when at least one test actually ran', () => {
  assert.equal(hasTestResults([]), false); // webServer timeout: no tests at all
  assert.equal(hasTestResults([{ status: 'skipped' }, { status: 'skipped' }]), false);
  assert.equal(hasTestResults([{ status: 'skipped' }, { status: 'failed' }]), true);
  assert.equal(hasTestResults(undefined), false);
});

test('issue keys from branch and pull request title, without duplicates', () => {
  const keys = (args) => resolveIssueKeys({ projectKey: 'ESHOP', ...args });
  assert.deepEqual(keys({ branch: 'ESHOP-1-x', title: 'ESHOP-2, eshop-1: fix cart (see ESHOP-30)' }), { issueKeys: ['ESHOP-1', 'ESHOP-2', 'ESHOP-30'] });
  assert.deepEqual(keys({ branch: 'fix-typo', title: 'Fix typo' }), { issueKeys: [] });
  // Other projects' keys and keys glued to other text are ignored.
  assert.deepEqual(keys({ title: 'PLAT-3 and XESHOP-4 and ESHOP-0' }), { issueKeys: [] });
  // Explicit issue first, then the branch's key.
  assert.deepEqual(keys({ issue: 'ESHOP-9', branch: 'ESHOP-1-x' }), { issueKeys: ['ESHOP-9', 'ESHOP-1'] });
  assert.deepEqual(keys({ issue: 'PLAT-1' }), { error: 'bad-issue' });
});

test('pull request number, link and branch slug', () => {
  assert.deepEqual(cleanPr(undefined), { pr: null });
  assert.deepEqual(cleanPr('42'), { pr: 42 });
  assert.deepEqual(cleanPr('0'), { error: 'bad-pr' });
  assert.deepEqual(cleanPr('42abc'), { error: 'bad-pr' });
  assert.equal(cleanUrl('https://github.com/me/shop/pull/42'), 'https://github.com/me/shop/pull/42');
  assert.equal(cleanUrl('javascript:alert(1)'), null);
  assert.equal(cleanUrl('http://example.com'), null);
  assert.equal(branchSlug('release/2.3'), 'release#2.3');
  assert.equal(branchSlug('main'), 'main');
  assert.equal(branchSlug(null), 'unknown');
});

test('pull request runs are never baselines', () => {
  assert.equal(isBaselineRun({ branch: 'main', pr: 7 }), false);
  assert.equal(isBaselineRun({ baseline: 'true', pr: 7 }), false);
  assert.equal(isBaselineRun({ branch: 'main' }), true);
});

test('pull request event state', () => {
  assert.deepEqual(cleanPrState('Merged'), { state: 'merged' });
  assert.deepEqual(cleanPrState('closed'), { state: 'closed' });
  assert.deepEqual(cleanPrState('open'), { state: 'open' });
  assert.deepEqual(cleanPrState('deleted'), { error: 'bad-state' });
  assert.deepEqual(cleanPrState(undefined), { error: 'bad-state' });
});
