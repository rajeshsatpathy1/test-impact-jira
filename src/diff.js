// Diff engine: compares one Jira issue's test runs ("candidate") against the default
// branch's runs from before the issue started ("baseline"), test by test.
// Pure functions only (no Forge imports), so the rules are unit tested with plain Node.
//
// Each stored run holds compact executions: { id, s: status, n: attempts, ... }.
// A status of 'flaky' means the test both failed and passed within that run (a retry pass,
// or mixed results across --repeat-each copies); 'failed' means every attempt failed.

import { sameCommit } from './runmeta.js';

export const BASELINE_WINDOW = 10; // how many baseline runs to compare against
export const MIN_EVIDENCE = 3; // fewer candidate attempts than this = "low evidence"

/**
 * Verdicts, in the order the panel lists them.
 *  regression  : stable (or flaky) on baseline, failing in every candidate run
 *  newly-flaky : stable on baseline, flaky on the change
 *  new-failing : no baseline history, failing on the change
 *  new-flaky   : no baseline history, flaky on the change
 *  fixed       : failing or flaky on baseline, stable on the change
 *  unchanged   : same picture on both sides (includes problems that already existed)
 *  new-stable  : new test that passes (not a problem; counted, not listed)
 */
export const VERDICT_ORDER = ['regression', 'newly-flaky', 'new-failing', 'new-flaky', 'fixed', 'unchanged', 'new-stable'];

/** Verdicts that mean "this issue made things worse" and should be fixed within the issue. */
export const INTRODUCED = new Set(['regression', 'newly-flaky', 'new-failing', 'new-flaky']);

/**
 * Collapse one test's results across several runs into a single state.
 *  stable  : every run passed
 *  failing : every run failed
 *  flaky   : anything else (a retry pass, or some runs passed and some failed)
 * Skipped results are ignored. Returns null when the test never ran.
 */
export function summarizeTest(executions) {
  const ran = executions.filter((e) => e.s !== 'skipped');
  if (ran.length === 0) return null;
  const attempts = ran.reduce((sum, e) => sum + (e.n || 1), 0);
  let state = 'flaky';
  if (ran.every((e) => e.s === 'passed')) state = 'stable';
  else if (ran.every((e) => e.s === 'failed')) state = 'failing';
  return { state, runs: ran.length, attempts };
}

const byTime = (a, b) => String(a.startedAt).localeCompare(String(b.startedAt));

/** Map of testId -> list of executions across the given runs. */
function groupByTest(runs) {
  const byTest = new Map();
  for (const run of runs) {
    for (const execution of run.executions || []) {
      const list = byTest.get(execution.id) || [];
      list.push(execution);
      byTest.set(execution.id, list);
    }
  }
  return byTest;
}

/** Pick the verdict for one test from its baseline and candidate summaries. */
export function verdictFor(baseline, candidate) {
  if (!baseline) {
    if (candidate.state === 'failing') return 'new-failing';
    if (candidate.state === 'flaky') return 'new-flaky';
    return 'new-stable';
  }
  if (candidate.state === 'failing' && baseline.state !== 'failing') return 'regression';
  if (candidate.state === 'flaky' && baseline.state === 'stable') return 'newly-flaky';
  if (candidate.state === 'stable' && baseline.state !== 'stable') return 'fixed';
  return 'unchanged';
}

/**
 * The issue's runs that describe the branch as it is now. When CI sends `base` (the commit the
 * branch is based on), only runs on the newest run's base count: after the branch merges the
 * default branch again, older runs were testing different starting code. Runs without a base
 * (older CI setups) are all used, as before.
 * Returns { runs, base, olderRuns } where olderRuns counts the runs left out.
 */
export function currentCandidateRuns(candidateRuns) {
  const sorted = [...candidateRuns].sort(byTime);
  const latest = sorted.at(-1);
  if (!latest || !latest.base) return { runs: sorted, base: null, olderRuns: 0 };
  const runs = sorted.filter((r) => sameCommit(r.base, latest.base));
  return { runs, base: latest.base, olderRuns: sorted.length - runs.length };
}

/**
 * Choose which baseline runs to compare with. `entries` are baseline index entries of one repo:
 * { runKey, commit, startedAt }.
 *  match 'base'  : the branch's base commit was tested on the default branch. Use only the runs
 *                  of that commit. Older runs are left out on purpose: they may predate a change
 *                  that another issue merged before the base, and mixing them in would make a
 *                  failure inherited from the default branch look like this issue's regression.
 *  match 'time'  : no run of that commit (or no base sent). Use the newest runs that started
 *                  before the issue's first current run.
 *  match 'newest': nothing before the issue either. Use the newest runs and flag it (fallback).
 *  match 'none'  : no baseline runs at all.
 */
export function chooseBaseline(entries, candidateRuns, base) {
  const sorted = [...entries].sort(byTime);
  if (sorted.length === 0) return { entries: [], match: 'none', fallback: false };
  if (base) {
    const atBase = sorted.filter((e) => sameCommit(e.commit, base));
    if (atBase.length > 0) return { entries: atBase.slice(-BASELINE_WINDOW), match: 'base', fallback: false };
  }
  const first = [...candidateRuns].sort(byTime)[0];
  const before = first ? sorted.filter((e) => String(e.startedAt) < String(first.startedAt)) : sorted;
  if (before.length > 0) return { entries: before.slice(-BASELINE_WINDOW), match: 'time', fallback: false };
  return { entries: sorted.slice(-BASELINE_WINDOW), match: 'newest', fallback: true };
}

/**
 * Compare an issue's runs against already chosen baseline runs (see chooseBaseline).
 * Returns one row per test that ran on the change, plus totals per verdict.
 * `titles` maps testId -> { title, file } (from the per-test stats) for display.
 */
export function compareRuns({ baselineRuns, candidateRuns, titles = new Map() }) {
  const baseByTest = groupByTest(baselineRuns);
  const candByTest = groupByTest(candidateRuns);

  const tests = [];
  for (const [testId, executions] of candByTest) {
    const candidate = summarizeTest(executions);
    if (!candidate) continue; // only skipped on the change: nothing to say
    const baseline = summarizeTest(baseByTest.get(testId) || []);
    const verdict = verdictFor(baseline, candidate);
    const info = titles.get(testId) || {};
    tests.push({
      testId,
      title: info.title || testId,
      file: info.file || null,
      verdict,
      introduced: INTRODUCED.has(verdict),
      // Too few attempts on the change to trust the verdict: show it, but as "low evidence".
      lowEvidence: candidate.attempts < MIN_EVIDENCE,
      baseline: baseline ? baseline.state : null,
      candidate: candidate.state,
      candidateAttempts: candidate.attempts,
    });
  }
  tests.sort((a, b) => VERDICT_ORDER.indexOf(a.verdict) - VERDICT_ORDER.indexOf(b.verdict)
    || a.title.localeCompare(b.title));

  const totals = Object.fromEntries(VERDICT_ORDER.map((v) => [v, 0]));
  for (const t of tests) totals[t.verdict] += 1;

  return {
    baselineRuns: baselineRuns.length,
    candidateRuns: candidateRuns.length,
    introducedCount: tests.filter((t) => t.introduced).length,
    totals,
    tests,
  };
}

/**
 * Apply pull request lifecycle to an issue's comparison groups.
 * `states` maps "<repo>|<pr>" to a stored PR record { state, mergeCommit }; a PR without a
 * record is open. Groups without a PR (CI on pushed branches) are always active.
 *  - closed (not merged): left out of the result and the introduced count. The approach was
 *    abandoned, so its test results are not this issue's outcome. Listed in `closed` instead.
 *  - merged: kept, marked as landed with its merge commit.
 * Returns { active, closed, introducedCount }.
 */
export function applyPrStates(groups, states = new Map()) {
  const active = [];
  const closed = [];
  for (const group of groups) {
    const record = group.pr ? states.get(`${group.repo}|${group.pr}`) : null;
    const prState = group.pr ? (record && record.state) || 'open' : null;
    if (prState === 'closed') {
      closed.push({ repo: group.repo, pr: group.pr, prUrl: group.prUrl, prTitle: group.prTitle, introducedCount: group.introducedCount });
    } else {
      active.push({ ...group, prState, mergeCommit: (record && record.mergeCommit) || null });
    }
  }
  return { active, closed, introducedCount: active.reduce((sum, g) => sum + g.introducedCount, 0) };
}
