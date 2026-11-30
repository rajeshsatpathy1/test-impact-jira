// Pure helpers that describe a run: which issue it belongs to, whether it is a baseline run,
// and the compact shape we store. No Forge imports, so these are unit tested with plain Node.

export const PROJECT_KEY_PATTERN = /^[A-Z][A-Z0-9_]{1,9}$/;
const ISSUE_KEY_PATTERN = /^[A-Z][A-Z0-9_]{1,9}-[1-9][0-9]*$/;
const DEFAULT_BRANCHES = ['main', 'master', 'trunk', 'develop'];
const MAX_TEXT = 200; // branch names and commit ids longer than this are cut

/** Trim free text from query parameters so a caller cannot store huge strings. */
export function cleanText(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, MAX_TEXT) : null;
}

/**
 * Work out which Jira issue a run belongs to.
 * 1. An explicit `issue` parameter wins (it must belong to the same project).
 * 2. Otherwise look for "<PROJECT>-<number>" in the branch name, e.g. "ESHOP-12-fix-cart"
 *    or "feature/eshop-12-cart" (matching is case-insensitive, the result is upper case).
 * Returns null when no issue can be found.
 */
export function resolveIssueKey({ projectKey, issue, branch }) {
  if (issue) {
    const key = issue.trim().toUpperCase();
    if (!ISSUE_KEY_PATTERN.test(key)) return { error: 'bad-issue' };
    if (!key.startsWith(`${projectKey}-`)) return { error: 'bad-issue' };
    return { issueKey: key };
  }
  if (branch) {
    const match = new RegExp(`(?:^|[^A-Za-z0-9])(${projectKey}-[1-9][0-9]*)(?![0-9])`, 'i').exec(branch);
    if (match) return { issueKey: match[1].toUpperCase() };
  }
  return { issueKey: null };
}

/**
 * A baseline run is a run of the default branch: the "before" picture that changes are
 * compared against. CI can say so explicitly (`baseline=true|false`); otherwise we treat
 * main/master/trunk/develop as baseline branches.
 */
export function isBaselineRun({ baseline, branch, issueKey }) {
  if (baseline === 'true') return true;
  if (baseline === 'false') return false;
  if (issueKey) return false;
  return DEFAULT_BRANCHES.includes(String(branch || '').toLowerCase());
}

/**
 * Compact per-test record stored inside a run. Titles and files are stored once per test
 * (in the test stats), not in every run, which keeps a 500-test run around 40 KB instead of
 * risking the 240 KiB storage object limit.
 *   id: test id, s: status, r: retries, d: duration in ms, e: error signature (or null),
 *   n: attempts in this run (Playwright --repeat-each copies collapsed into one record)
 */
export function compactExecution(execution) {
  return {
    id: execution.testId,
    s: execution.status,
    r: execution.retries,
    d: execution.durationMs,
    e: execution.errorSignature,
    n: execution.repeats || 1,
  };
}

/** Split an array into chunks of `size` (KVS batch calls accept at most 25 keys). */
export function chunk(items, size = 25) {
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
