import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveIssueKey, isBaselineRun, compactExecution, chunk, cleanText } from '../src/runmeta.js';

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
