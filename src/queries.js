// Read side: loads stored runs and per-test stats for the issue panel.
import { kvs, WhereConditions } from '@forge/kvs';
import { verdictFor } from './stats';

const MAX_ITEMS = 200; // safety cap so a large project cannot blow the response size

async function listByPrefix(prefix) {
  const items = [];
  let cursor;
  do {
    let query = kvs.query().where('key', WhereConditions.beginsWith(prefix)).limit(100);
    if (cursor) query = query.cursor(cursor);
    const page = await query.getMany();
    items.push(...page.results.map((r) => r.value));
    cursor = page.nextCursor;
  } while (cursor && items.length < MAX_ITEMS);
  return items;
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

  return { projectKey: key, requestedProjectKey: projectKey, usingFallback, runs, tests, linked };
}
