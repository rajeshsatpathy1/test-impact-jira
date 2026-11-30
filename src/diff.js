// Diff engine: compares one Jira issue's test runs ("candidate") against the default
// branch's runs from before the issue started ("baseline"), test by test.
// Pure functions only (no Forge imports), so the rules are unit tested with plain Node.
//
// Each stored run holds compact executions: { id, s: status, n: attempts, ... }.
// A status of 'flaky' means the test both failed and passed within that run (a retry pass,
// or mixed results across --repeat-each copies); 'failed' means every attempt failed.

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
 * Choose baseline runs: the newest BASELINE_WINDOW baseline runs that started before the
 * issue's first run. If there are none (e.g. the baseline was posted later), fall back to
 * the newest baseline runs overall and say so, so the panel can show that caveat.
 */
export function pickBaselineRuns(baselineRuns, candidateRuns) {
  const byTime = (a, b) => String(a.startedAt).localeCompare(String(b.startedAt));
  const sorted = [...baselineRuns].sort(byTime);
  const firstCandidate = [...candidateRuns].sort(byTime)[0];
  const before = firstCandidate
    ? sorted.filter((r) => String(r.startedAt) < String(firstCandidate.startedAt))
    : sorted;
  if (before.length > 0) return { runs: before.slice(-BASELINE_WINDOW), fallback: false };
  return { runs: sorted.slice(-BASELINE_WINDOW), fallback: sorted.length > 0 };
}

/**
 * Compare an issue's runs against the baseline.
 * Returns one row per test that ran on the change, plus totals per verdict.
 * `titles` maps testId -> { title, file } (from the per-test stats) for display.
 */
export function compareRuns({ baselineRuns, candidateRuns, titles = new Map() }) {
  const picked = pickBaselineRuns(baselineRuns, candidateRuns);
  const baseByTest = groupByTest(picked.runs);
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
    baselineRuns: picked.runs.length,
    baselineFallback: picked.fallback,
    candidateRuns: candidateRuns.length,
    introducedCount: tests.filter((t) => t.introduced).length,
    totals,
    tests,
  };
}
