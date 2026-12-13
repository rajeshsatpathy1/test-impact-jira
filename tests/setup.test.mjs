import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hashToken, newToken, providedToken, tokenMatchesHash } from '../src/setup.js';

const token = 'a'.repeat(64);
const hash = hashToken(token);

test('new tokens are 64 hex characters and differ each time', () => {
  const a = newToken();
  assert.match(a, /^[0-9a-f]{64}$/);
  assert.notEqual(a, newToken());
});

test('the token header is read in either case and as an array', () => {
  assert.equal(providedToken({ 'x-test-impact-token': [token] }), token);
  assert.equal(providedToken({ 'X-Test-Impact-Token': token }), token);
  assert.equal(providedToken({}), null);
  assert.equal(providedToken({ 'x-test-impact-token': [''] }), null);
  assert.equal(providedToken(undefined), null);
});

test('only the token whose hash is stored is accepted', () => {
  assert.equal(tokenMatchesHash({ 'x-test-impact-token': [token] }, hash), true);
  assert.equal(tokenMatchesHash({ 'x-test-impact-token': ['b'.repeat(64)] }, hash), false);
  assert.equal(tokenMatchesHash({}, hash), false);
});

test('a missing or malformed stored hash refuses everything', () => {
  assert.equal(tokenMatchesHash({ 'x-test-impact-token': [token] }, undefined), false);
  assert.equal(tokenMatchesHash({ 'x-test-impact-token': [token] }, 'not-a-hash'), false);
  // The stored value is a hash: sending the hash itself as the token must not work.
  assert.equal(tokenMatchesHash({ 'x-test-impact-token': [hash] }, hash), false);
});

test('log summaries keep outcome and counts, not repo, issue keys or titles', async () => {
  const { logSummary } = await import('../src/logging.js');
  const line = logSummary({
    outcome: 'created-clean', runId: 'abc', repo: 'acme/shop', issueKeys: ['ESHOP-1'], baseline: false,
    counts: { passed: 3, failed: 0 }, tests: 3, verdict: { introducedCount: 0, introduced: [{ title: 'checkout works' }] },
  });
  assert.deepEqual(JSON.parse(line), {
    outcome: 'created-clean', runId: 'abc', counts: { passed: 3, failed: 0 }, tests: 3, baseline: false, introduced: 0,
  });
  assert.ok(!line.includes('acme') && !line.includes('ESHOP') && !line.includes('checkout'));
});
