// Read side: loads stored runs and per-test stats for the issue panel.
import { kvs, WhereConditions } from '@forge/kvs';
import { verdictFor } from './stats';
import { compareRuns, BASELINE_WINDOW } from './diff';
import { chunk } from './runmeta';

const MAX_ITEMS = 200; // safety cap so a large project cannot blow the response size

/** List { key, value } entries under a prefix, 100 per page (the KVS maximum). */
async function listEntries(prefix) {
  const items = [];
  let cursor;
  do {
    let query = kvs.query().where('key', WhereConditions.beginsWith(prefix)).limit(100);
    if (cursor) query = query.cursor(cursor);
    const page = await query.getMany();
    items.push(...page.results);
    cursor = page.nextCursor;
  } while (cursor && items.length < MAX_ITEMS);
  return items;
}

async function listByPrefix(prefix) {
  return (await listEntries(prefix)).map((r) => r.value);
}

/**
 * Index keys look like `<prefix><startedAt>:<runId>`. startedAt is an ISO time that itself
 * contains colons, so cut off the runId at the last colon instead of splitting.
 */
function startedAtFromIndexKey(key, prefix) {
  const rest = key.slice(prefix.length);
  return rest.slice(0, rest.lastIndexOf(':'));
}

/** Load full run objects for a list of run keys, 25 per storage call. */
async function loadRuns(runKeys) {
  const runs = [];
  for (const group of chunk(runKeys)) {
    const result = await kvs.batchGet(group.map((key) => ({ key })));
    runs.push(...(result.successfulKeys || []).map((item) => item.value));
  }
  return runs;
}

/**
 * Compare an issue's runs with the baseline runs from before the issue started.
 * Only the needed runs are loaded: the issue's runs and at most BASELINE_WINDOW baselines.
 * Returns null when the issue has no runs yet.
 */
async function issueImpact(projectKey, issueKey, tests) {
  const candPrefix = `runidx:${projectKey}:${issueKey}:`;
  const candIndex = await listEntries(candPrefix);
  if (candIndex.length === 0) return null;
  const firstStart = candIndex.map((e) => startedAtFromIndexKey(e.key, candPrefix)).sort()[0];

  const basePrefix = `base:${projectKey}:`;
  const baseIndex = (await listEntries(basePrefix))
    .map((e) => ({ runKey: e.value, startedAt: startedAtFromIndexKey(e.key, basePrefix) }))
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  const before = baseIndex.filter((e) => e.startedAt < firstStart);
  // Same rule as pickBaselineRuns: prefer runs before the issue, else the newest ones.
  const baseKeys = (before.length > 0 ? before : baseIndex).slice(-BASELINE_WINDOW).map((e) => e.runKey);

  const [candidateRuns, baselineRuns] = await Promise.all([
    loadRuns(candIndex.map((e) => e.value)),
    loadRuns(baseKeys),
  ]);
  const titles = new Map(tests.map((t) => [t.testId, { title: t.title, file: t.file }]));
  return compareRuns({ baselineRuns, candidateRuns, titles });
}

/** Newest runs for a project, without the per-test details (those can be large). */
async function recentRuns(projectKey, limit = 8) {
  const runs = await listByPrefix(`run:${projectKey}:`);
  return runs
    .sort((a, b) => String(a.startedAt).localeCompare(String(b.startedAt)))
    .slice(-limit)
    .reverse()
    .map(({ runId, startedAt, branch, commit, issueKey, baseline, counts, durationMs }) => ({
      runId, startedAt, branch, commit, issueKey: issueKey || null, baseline: Boolean(baseline), counts, durationMs,
    }));
}

async function allTests(projectKey) {
  const tests = await listByPrefix(`test:${projectKey}:`);
  return tests.map((t) => ({
    testId: t.testId,
    title: t.title,
    file: t.file,
    runs: t.runs,
    failures: t.failures,
    flakyRuns: t.flakyRuns,
    flakeScore: t.flakeScore || 0,
    verdict: verdictFor(t),
    lastErrorSignature: t.lastErrorSignature || null,
    lastErrorMessage: t.lastErrorMessage || null,
  }));
}

/** Find which project has data when the Jira project key has none (demo convenience). */
async function anyProjectKey() {
  const page = await kvs.query().where('key', WhereConditions.beginsWith('run:')).limit(1).getMany();
  const first = page.results[0];
  return first ? first.value.projectKey : null;
}

/**
 * Data for the issue panel.
 * `linked` = tests whose title mentions this issue key (e.g. "PROJ-12 checkout works").
 */
export async function getOverview({ projectKey, issueKey }) {
  let key = projectKey;
  let usingFallback = false;
  let runs = await recentRuns(key);
  if (runs.length === 0) {
    const fallback = await anyProjectKey();
    if (fallback && fallback !== key) {
      key = fallback;
      usingFallback = true;
      runs = await recentRuns(key);
    }
  }

  const tests = await allTests(key);
  const rank = { failing: 0, flaky: 1, stable: 2 };
  tests.sort((a, b) => rank[a.verdict] - rank[b.verdict] || b.flakeScore - a.flakeScore);

  const linked = issueKey
    ? tests.filter((t) => t.title.toUpperCase().includes(issueKey.toUpperCase()))
    : [];

  // Per-issue comparison against the baseline; skipped for another project's demo data.
  const impact = issueKey && !usingFallback ? await issueImpact(key, issueKey, tests) : null;

  return { projectKey: key, requestedProjectKey: projectKey, issueKey, usingFallback, runs, tests, linked, impact };
}
