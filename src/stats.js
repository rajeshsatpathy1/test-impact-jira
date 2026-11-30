// Pure per-test statistics (no Forge imports) so it can be unit tested with plain Node.
const FLAKE_WINDOW = 30; // number of recent outcomes kept per test

/** Fold one run's outcome for a test into its rolling stats. */
export function updateStats(previous, execution, startedAt) {
  const stats = previous || {
    testId: execution.testId,
    title: execution.title,
    file: execution.file,
    project: execution.project,
    runs: 0,
    failures: 0,
    flakyRuns: 0,
    recent: [], // 'p' passed, 'f' failed, 'x' flaky, newest last
    lastErrorSignature: null,
  };
  if (execution.status === 'skipped') return stats;

  stats.runs += 1;
  if (execution.status === 'failed') stats.failures += 1;
  if (execution.status === 'flaky') stats.flakyRuns += 1;
  stats.recent = [...stats.recent, { passed: 'p', failed: 'f', flaky: 'x' }[execution.status]].slice(-FLAKE_WINDOW);
  stats.lastSeen = startedAt;
  if (execution.errorSignature) stats.lastErrorSignature = execution.errorSignature;

  // Flake score: share of recent runs in which the test only passed after a retry.
  const flakyRuns = stats.recent.filter((r) => r === 'x').length;
  stats.flakeScore = Number((flakyRuns / stats.recent.length).toFixed(3));
  return stats;
}

/**
 * Plain-language verdict for a test from its rolling stats.
 *  - failing: the last 3 recorded outcomes were all hard failures (likely a real regression)
 *  - flaky:   flake score at or above the threshold (passes only after retries)
 *  - stable:  everything else
 */
export function verdictFor(stats, flakyThreshold = 0.1) {
  const recent = stats.recent || [];
  const lastThree = recent.slice(-3);
  if (lastThree.length === 3 && lastThree.every((r) => r === 'f')) return 'failing';
  if ((stats.flakeScore || 0) >= flakyThreshold) return 'flaky';
  if (recent[recent.length - 1] === 'f') return 'failing';
  return 'stable';
}
