import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  summarizeTest, verdictFor, chooseBaseline, currentCandidateRuns, compareRuns, applyPrStates, BASELINE_WINDOW,
} from '../src/diff.js';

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

// Baseline index entries as queries.js builds them.
const entry = (startedAt, commit) => ({ runKey: `run:${startedAt}`, startedAt, commit });

test('chooseBaseline: the base commit picks the default-branch runs to compare with', () => {
  const entries = Array.from({ length: 15 }, (_, i) => entry(`2026-11-${String(i + 1).padStart(2, '0')}`, `c0ffee${String(i).padStart(2, '0')}`));
  // Branch based on the commit of day 12; its runs happen later, after main moved on.
  const picked = chooseBaseline(entries, [run('2026-11-20', [])], 'c0ffee11aaaa');
  assert.equal(picked.match, 'base');
  // Only the base commit's own runs: older ones may predate another issue's merged change.
  assert.deepEqual(picked.entries.map((e) => e.startedAt), ['2026-11-12']);
  // A re-run of the same commit adds evidence.
  const rerun = chooseBaseline([...entries, entry('2026-11-16', 'c0ffee11')], [run('2026-11-20', [])], 'c0ffee11');
  assert.equal(rerun.entries.length, 2);
  assert.ok(BASELINE_WINDOW >= 2);
  // Short and long ids of the same commit match each other.
  assert.equal(chooseBaseline(entries, [run('2026-11-20', [])], 'c0ffee03').entries.at(-1).startedAt, '2026-11-04');
});

test('chooseBaseline: without a tested base, use time; then newest; then nothing', () => {
  const entries = [entry('2026-11-01', 'aaaaaaa'), entry('2026-11-05', 'bbbbbbb')];
  const untested = chooseBaseline(entries, [run('2026-11-03', [])], 'ccccccc');
  assert.deepEqual([untested.match, untested.entries.map((e) => e.startedAt)], ['time', ['2026-11-01']]);
  const noBase = chooseBaseline(entries, [run('2026-11-09', [])], null);
  assert.deepEqual([noBase.match, noBase.entries.length], ['time', 2]);
  const late = chooseBaseline([entry('2026-11-20', 'ddddddd')], [run('2026-11-01', [])], null);
  assert.deepEqual([late.match, late.fallback], ['newest', true]);
  assert.deepEqual(chooseBaseline([], [run('2026-11-01', [])], 'ccccccc'), { entries: [], match: 'none', fallback: false });
});

test('currentCandidateRuns: only runs on the newest base count', () => {
  const runs = [
    { startedAt: '1', base: 'aaaaaaa1' },
    { startedAt: '2', base: 'aaaaaaa1' },
    { startedAt: '3', base: 'bbbbbbb2' }, // branch merged the default branch again
    { startedAt: '4', base: 'bbbbbbb2ffff' },
  ];
  const current = currentCandidateRuns(runs);
  assert.deepEqual([current.runs.map((r) => r.startedAt), current.base, current.olderRuns], [['3', '4'], 'bbbbbbb2ffff', 2]);
  // Runs without a base (older CI setups) are all used.
  const legacy = currentCandidateRuns([{ startedAt: '1' }, { startedAt: '2' }]);
  assert.deepEqual([legacy.runs.length, legacy.base, legacy.olderRuns], [2, null, 0]);
});

test('merge-base baseline: a regression inherited from main is not blamed on the issue', () => {
  // main@m1: test "a" passes. Another issue breaks "a" in main@m2. Our issue merges m2.
  const m1 = run('2026-11-01', [ex('a', 'passed')]);
  const m2 = run('2026-11-03', [ex('a', 'failed')]);
  const entries = [{ ...entry(m1.startedAt, '1111111'), run: m1 }, { ...entry(m2.startedAt, '2222222'), run: m2 }];
  const issueRuns = [
    { ...run('2026-11-02', [ex('a', 'passed', 3)]), base: '1111111' },
    { ...run('2026-11-04', [ex('a', 'failed', 3)]), base: '2222222' },
  ];
  const current = currentCandidateRuns(issueRuns);
  const chosen = chooseBaseline(entries, current.runs, current.base);
  const result = compareRuns({ baselineRuns: chosen.entries.map((e) => e.run), candidateRuns: current.runs });
  assert.equal(chosen.match, 'base');
  assert.equal(result.tests[0].verdict, 'unchanged'); // failing on both sides
  assert.equal(result.introducedCount, 0);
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

test('PR lifecycle: closed PRs drop out, merged ones stay as landed, open is the default', () => {
  const groups = [
    { repo: 'me/shop', pr: 1, introducedCount: 1 }, // merged
    { repo: 'me/shop', pr: 2, introducedCount: 2, prTitle: 'old approach' }, // closed
    { repo: 'me/shop', pr: 3, introducedCount: 0 }, // no record: open
    { repo: 'me/shop', pr: null, introducedCount: 4 }, // pushed-branch runs: always active
  ];
  const states = new Map([
    ['me/shop|1', { state: 'merged', mergeCommit: 'abcdef1' }],
    ['me/shop|2', { state: 'closed' }],
  ]);
  const { active, closed, introducedCount } = applyPrStates(groups, states);
  assert.deepEqual(active.map((g) => [g.pr, g.prState, g.mergeCommit]), [[1, 'merged', 'abcdef1'], [3, 'open', null], [null, null, null]]);
  assert.deepEqual(closed.map((c) => [c.pr, c.introducedCount, c.prTitle]), [[2, 2, 'old approach']]);
  assert.equal(introducedCount, 5); // the closed PR's 2 are not counted
  // A reopened PR is stored as open and counts again.
  assert.equal(applyPrStates([groups[1]], new Map([['me/shop|2', { state: 'open' }]])).introducedCount, 2);
});
