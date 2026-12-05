// Pure helpers that describe a run: which issue it belongs to, whether it is a baseline run,
// and the compact shape we store. No Forge imports, so these are unit tested with plain Node.
import { createHash } from 'node:crypto';

export const PROJECT_KEY_PATTERN = /^[A-Z][A-Z0-9_]{1,9}$/;
const ISSUE_KEY_PATTERN = /^[A-Z][A-Z0-9_]{1,9}-[1-9][0-9]*$/;
const DEFAULT_BRANCHES = ['main', 'master', 'trunk', 'develop'];
const MAX_TEXT = 200; // branch names and commit ids longer than this are cut

// Runs posted without a `repo` parameter belong to this repo, so old CI setups keep working.
export const DEFAULT_REPO = 'default';
const REPO_PATTERN = /^[a-z0-9._-]{1,100}(\/[a-z0-9._-]{1,100})?$/;
const COMMIT_PATTERN = /^[0-9a-f]{7,40}$/;

/**
 * Validate the `repo` parameter, e.g. "owner/name" or "name" (stored lower case).
 * Missing means DEFAULT_REPO. Returns { repo } or { error: 'bad-repo' }.
 */
export function cleanRepo(value) {
  const text = cleanText(value);
  if (!text) return { repo: DEFAULT_REPO };
  const repo = text.toLowerCase();
  return REPO_PATTERN.test(repo) ? { repo } : { error: 'bad-repo' };
}

/** Storage keys allow letters, digits and `:._-#` only, so "owner/name" is stored as "owner#name". */
export function repoSlug(repo) {
  return repo.replace('/', '#');
}

/**
 * Validate the `base` parameter: the commit the branch is based on (git merge-base with the
 * default branch), 7 to 40 hex characters. Returns { base } (null when missing) or { error: 'bad-base' }.
 */
export function cleanBase(value) {
  const text = cleanText(value);
  if (!text) return { base: null };
  const base = text.toLowerCase();
  return COMMIT_PATTERN.test(base) ? { base } : { error: 'bad-base' };
}

/** True when two commit ids name the same commit; a short id matches a longer one it starts. */
export function sameCommit(a, b) {
  if (!a || !b) return false;
  const x = String(a).toLowerCase();
  const y = String(b).toLowerCase();
  if (Math.min(x.length, y.length) < 7) return false;
  return x.startsWith(y) || y.startsWith(x);
}

/**
 * Test ids are hashes of file, title and Playwright project. Two repos can have the same spec
 * file and title, so tests from a named repo get an id that includes the repo. Tests from
 * DEFAULT_REPO keep their plain id, so data posted before repos existed stays valid.
 */
export function scopeTestId(testId, repo) {
  if (!repo || repo === DEFAULT_REPO) return testId;
  return createHash('sha256').update(`${repo}|${testId}`).digest('hex').slice(0, 12);
}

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
 * All Jira issues a run belongs to, in order: the explicit `issue`, the key in the branch name,
 * then every key of this project in the pull request title ("ESHOP-1 ESHOP-2: fix cart" belongs
 * to both issues). Duplicates are removed. Returns { issueKeys } or { error: 'bad-issue' }.
 */
export function resolveIssueKeys({ projectKey, issue, branch, title }) {
  const first = resolveIssueKey({ projectKey, issue, branch });
  if (first.error) return first;
  const keys = first.issueKey ? [first.issueKey] : [];
  // When an explicit issue was given, the branch was not looked at; include its key too.
  if (issue && branch) {
    const fromBranch = resolveIssueKey({ projectKey, branch }).issueKey;
    if (fromBranch) keys.push(fromBranch);
  }
  if (title) {
    const pattern = new RegExp(`(?:^|[^A-Za-z0-9])(${projectKey}-[1-9][0-9]*)(?![0-9])`, 'gi');
    for (const match of title.matchAll(pattern)) keys.push(match[1].toUpperCase());
  }
  return { issueKeys: [...new Set(keys)] };
}

/** Validate the `pr` parameter (a pull request number). Returns { pr } (null when missing) or { error: 'bad-pr' }. */
export function cleanPr(value) {
  const text = cleanText(value);
  if (!text) return { pr: null };
  return /^[1-9][0-9]{0,8}$/.test(text) ? { pr: Number(text) } : { error: 'bad-pr' };
}

/**
 * Validate the `state` of a pull request event: open (opened or reopened), closed (closed
 * without merging) or merged. Returns { state } or { error: 'bad-state' }.
 */
export function cleanPrState(value) {
  const state = (cleanText(value) || '').toLowerCase();
  return ['open', 'closed', 'merged'].includes(state) ? { state } : { error: 'bad-state' };
}

/** Keep a link only if it is a plain https URL; anything else is dropped (the link is optional). */
export function cleanUrl(value) {
  const text = cleanText(value);
  return text && /^https:\/\/[^\s"'<>]+$/.test(text) ? text : null;
}

/**
 * Branch names as storage key parts: keys allow letters, digits and `:._-#` only, and `:` is
 * our separator, so every other character becomes "#" ("release/2.3" -> "release#2.3").
 */
export function branchSlug(branch) {
  return String(branch || 'unknown').replace(/[^A-Za-z0-9._-]/g, '#');
}

/**
 * A baseline run is a run of the default branch: the "before" picture that changes are
 * compared against. CI can say so explicitly (`baseline=true|false`); otherwise we treat
 * main/master/trunk/develop as baseline branches. Pull request runs are never baselines.
 */
export function isBaselineRun({ baseline, branch, issueKey, pr }) {
  if (pr) return false;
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

/**
 * True when a parsed report actually tested something: at least one test that was not skipped.
 * A report with no results usually means the app under test never started (for example a
 * Playwright webServer timeout). Storing it would make the panel say "nothing introduced".
 */
export function hasTestResults(executions) {
  return (executions || []).some((e) => e.status !== 'skipped');
}

/** Split an array into chunks of `size` (KVS batch calls accept at most 25 keys). */
export function chunk(items, size = 25) {
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
