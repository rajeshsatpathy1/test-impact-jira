import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parsePlaywrightReport, normalizeErrorMessage } from '../src/parsers/playwright.js';
import { updateStats, verdictFor } from '../src/stats.js';

test('verdicts: failing, flaky, stable', () => {
  assert.equal(verdictFor({ recent: ['p', 'f', 'f', 'f'], flakeScore: 0 }), 'failing');
  assert.equal(verdictFor({ recent: ['p', 'x', 'p', 'p'], flakeScore: 0.25 }), 'flaky');
  assert.equal(verdictFor({ recent: ['p', 'p', 'p'], flakeScore: 0 }), 'stable');
});

const load = (name) => JSON.parse(readFileSync(new URL(`../samples/${name}`, import.meta.url), 'utf8'));

test('clean eShop run: 4 passed, nothing flaky', () => {
  const run = parsePlaywrightReport(load('eshop-playwright-run1.json'));
  assert.deepEqual(run.counts, { passed: 4, failed: 0, flaky: 0, skipped: 0 });
  assert.equal(run.executions.length, 4);
  assert.ok(run.executions.every((e) => e.errorSignature === null));
});

test('repeated copies of a test collapse into one result per test', () => {
  const run = parsePlaywrightReport(load('eshop-playwright-flaky-repeat6.json'));
  const ids = run.executions.map((e) => e.testId);
  assert.equal(new Set(ids).size, ids.length, 'one execution per test id');
  const total = run.counts.passed + run.counts.failed + run.counts.flaky + run.counts.skipped;
  assert.equal(total, run.executions.length, 'counts add up to the number of tests');
  // The injected test failed or needed retries in some copies, so it must not be reported as passed.
  const injected = run.executions.find((e) => e.title.includes('injected-flaky'));
  assert.notEqual(injected.status, 'passed');
  assert.ok(injected.repeats > 1);
});

test('flaky executions carry retries and an error signature', () => {
  const run = parsePlaywrightReport(load('eshop-playwright-flaky-repeat6.json'));
  const flaky = run.executions.filter((e) => e.status === 'flaky');
  assert.ok(flaky.length > 0);
  for (const e of flaky) {
    assert.ok(e.retries >= 1);
    assert.ok(e.errorSignature, 'flaky test should keep the error that caused the retry');
  }
});

test('test ids are stable across repeats of the same test', () => {
  const run = parsePlaywrightReport(load('eshop-playwright-flaky-repeat6.json'));
  const ids = new Set(run.executions.filter((e) => e.title.includes('injected-flaky')).map((e) => e.testId));
  assert.equal(ids.size, 1);
});

test('numbers and ids do not change the signature', () => {
  assert.equal(
    normalizeErrorMessage('Timeout 800ms exceeded.'),
    normalizeErrorMessage('Timeout 1200ms exceeded.')
  );
});

test('rejects non-Playwright input', () => {
  assert.throws(() => parsePlaywrightReport({ hello: 'world' }), /Not a Playwright JSON report/);
  assert.throws(() => parsePlaywrightReport(null), /Not a Playwright JSON report/);
});

test('flake score reflects the rolling window', () => {
  let stats = null;
  for (const status of ['passed', 'flaky', 'passed', 'flaky']) {
    stats = updateStats(stats, { testId: 't', title: 'T', file: 'f', project: 'p', status }, '2026-11-30T00:00:00Z');
  }
  assert.equal(stats.runs, 4);
  assert.equal(stats.flakyRuns, 2);
  assert.equal(stats.flakeScore, 0.5);
});
