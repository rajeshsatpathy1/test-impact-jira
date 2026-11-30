import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarizeTest, verdictFor, pickBaselineRuns, compareRuns, BASELINE_WINDOW } from '../src/diff.js';

const run = (startedAt, executions) => ({ startedAt, executions });
const ex = (id, s, n = 1) => ({ id, s, n });

test('summarizeTest collapses runs into stable, failing or flaky', () => {
  assert.deepEqual(summarizeTest([ex('a', 'passed'), ex('a', 'passed', 3)]), { state: 'stable', runs: 2, attempts: 4 });
  assert.equal(summarizeTest([ex('a', 'failed'), ex('a', 'failed')]).state, 'failing');
  assert.equal(summarizeTest([ex('a', 'passed'), ex('a', 'failed')]).state, 'flaky');
  assert.equal(summarizeTest([ex('a', 'flaky')]).state, 'flaky');
  assert.equal(summarizeTest([ex('a', 'skipped')]), null);
});

test('verdict rules', () => {
  const s = (state) => ({ state });
  assert.equal(verdictFor(s('stable'), s('failing')), 'regression');
  assert.equal(verdictFor(s('flaky'), s('failing')), 'regression');
  assert.equal(verdictFor(s('stable'), s('flaky')), 'newly-flaky');
  assert.equal(verdictFor(s('flaky'), s('stable')), 'fixed');
  assert.equal(verdictFor(s('failing'), s('stable')), 'fixed');
  // Problems that already existed on the baseline are not blamed on the issue.
  assert.equal(verdictFor(s('flaky'), s('flaky')), 'unchanged');
  assert.equal(verdictFor(s('failing'), s('failing')), 'unchanged');
  assert.equal(verdictFor(s('failing'), s('flaky')), 'unchanged');
  assert.equal(verdictFor(null, s('failing')), 'new-failing');
  assert.equal(verdictFor(null, s('flaky')), 'new-flaky');
  assert.equal(verdictFor(null, s('stable')), 'new-stable');
});

test('baseline uses runs before the issue started, newest first window', () => {
  const base = Array.from({ length: 15 }, (_, i) => run(`2026-11-${String(i + 1).padStart(2, '0')}`, []));
  const picked = pickBaselineRuns(base, [run('2026-11-13', [])]);
  assert.equal(picked.fallback, false);
  assert.equal(picked.runs.length, BASELINE_WINDOW);
  assert.equal(picked.runs.at(-1).startedAt, '2026-11-12');
  // No baseline before the issue: fall back to the newest baseline runs, flagged.
  const late = pickBaselineRuns([run('2026-11-20', [])], [run('2026-11-01', [])]);
  assert.deepEqual([late.runs.length, late.fallback], [1, true]);
  assert.deepEqual(pickBaselineRuns([], [run('2026-11-01', [])]), { runs: [], fallback: false });
});

test('compareRuns: the demo case (one injected flaky test on the issue branch)', () => {
  const baseline = [run('2026-11-28T10:00', [ex('a', 'passed'), ex('b', 'passed'), ex('c', 'flaky')])];
  const candidate = [run('2026-11-29T10:00', [ex('a', 'passed'), ex('b', 'failed', 3), ex('c', 'flaky'), ex('new', 'flaky', 6)])];
  const titles = new Map([['new', { title: 'Injected flaky test', file: 'e2e/x.spec.ts' }]]);
  const result = compareRuns({ baselineRuns: baseline, candidateRuns: candidate, titles });

  const byId = Object.fromEntries(result.tests.map((t) => [t.testId, t]));
  assert.equal(byId.a.verdict, 'unchanged');
  assert.equal(byId.b.verdict, 'regression');
  assert.equal(byId.c.verdict, 'unchanged'); // already flaky on main: not this issue's fault
  assert.equal(byId.new.verdict, 'new-flaky');
  assert.equal(byId.new.title, 'Injected flaky test');
  assert.equal(byId.new.lowEvidence, false); // 6 attempts
  assert.equal(byId.a.lowEvidence, true); // 1 attempt
  assert.equal(result.introducedCount, 2);
  assert.deepEqual([result.tests[0].verdict, result.tests[1].verdict], ['regression', 'new-flaky']);
  assert.equal(result.totals.unchanged, 2);
});

test('compareRuns: fixed tests and tests only skipped on the change', () => {
  const baseline = [run('1', [ex('a', 'failed'), ex('b', 'passed')])];
  const candidate = [run('2', [ex('a', 'passed', 3), ex('b', 'skipped')])];
  const result = compareRuns({ baselineRuns: baseline, candidateRuns: candidate });
  assert.deepEqual(result.tests.map((t) => [t.testId, t.verdict]), [['a', 'fixed']]);
  assert.equal(result.introducedCount, 0);
});
