// What the app writes to its logs. Logs are read by the developer, not the customer, so they
// carry outcomes, ids and counts only: never repo names, issue keys or test titles.

/** What may be logged about a result: its outcome, ids and counts. */
export function logSummary(result) {
  const r = result || {};
  const summary = { outcome: r.outcome };
  if (r.runId) summary.runId = r.runId;
  if (r.counts) summary.counts = r.counts;
  if (typeof r.tests === 'number') summary.tests = r.tests;
  if (typeof r.baseline === 'boolean') summary.baseline = r.baseline;
  if (r.verdict && typeof r.verdict.introducedCount === 'number') summary.introduced = r.verdict.introducedCount;
  if (typeof r.deleted === 'number') summary.deleted = r.deleted;
  return JSON.stringify(summary);
}
