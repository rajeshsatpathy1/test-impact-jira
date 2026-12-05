// Read side: loads stored runs and per-test stats for the issue panel.
import { kvs, WhereConditions } from '@forge/kvs';
import { verdictFor } from './stats';
import { compareRuns, chooseBaseline, currentCandidateRuns } from './diff';
import { chunk, repoSlug, DEFAULT_REPO } from './runmeta';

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
 * Compare an issue's runs with the default branch, separately for each repo the issue has runs
 * in (one story can span several repos). Per repo:
 *  - candidate = the issue's runs on the branch's current base (see currentCandidateRuns)
 *  - baseline  = that repo's default-branch runs up to the base commit (see chooseBaseline)
 * Only the needed runs are loaded. Returns null when the issue has no runs yet.
 */
async function issueImpact(projectKey, issueKey, tests) {
  const candIndex = await listEntries(`runidx:${projectKey}:${issueKey}:`);
  if (candIndex.length === 0) return null;
  const allCandidates = await loadRuns(candIndex.map((e) => e.value));

  const byRepo = new Map();
  for (const run of allCandidates) {
    const repo = run.repo || DEFAULT_REPO;
    byRepo.set(repo, [...(byRepo.get(repo) || []), run]);
  }

  const titles = new Map(tests.map((t) => [t.testId, { title: t.title, file: t.file }]));
  const repos = [];
  for (const [repo, runs] of byRepo) {
    const current = currentCandidateRuns(runs);
    const basePrefix = `base:${projectKey}:${repoSlug(repo)}:`;
    const baseIndex = (await listEntries(basePrefix)).map((e) => ({
      runKey: e.value.runKey,
      commit: e.value.commit,
      startedAt: startedAtFromIndexKey(e.key, basePrefix),
    }));
    const chosen = chooseBaseline(baseIndex, current.runs, current.base);
    const baselineRuns = await loadRuns(chosen.entries.map((e) => e.runKey));
    repos.push({
      repo,
      base: current.base,
      olderRuns: current.olderRuns,
      baselineMatch: chosen.match,
      baselineFallback: chosen.fallback,
      ...compareRuns({ baselineRuns, candidateRuns: current.runs, titles }),
    });
  }
  repos.sort((a, b) => a.repo.localeCompare(b.repo));
  return { repos, introducedCount: repos.reduce((sum, r) => sum + r.introducedCount, 0) };
}

/** Newest runs for a project, without the per-test details (those can be large). */
async function recentRuns(projectKey, limit = 8) {
  const runs = await listByPrefix(`run:${projectKey}:`);
  return runs
    .sort((a, b) => String(a.startedAt).localeCompare(String(b.startedAt)))
    .slice(-limit)
    .reverse()
    .map(({ runId, repo, startedAt, branch, commit, base, issueKey, baseline, counts, durationMs }) => ({
      runId, repo: repo || DEFAULT_REPO, startedAt, branch, commit, base: base || null,
      issueKey: issueKey || null, baseline: Boolean(baseline), counts, durationMs,
    }));
}

async function allTests(projectKey) {
  const tests = await listByPrefix(`test:${projectKey}:`);
  return tests.map((t) => ({
    testId: t.testId,
    repo: t.repo || DEFAULT_REPO,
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

/**
 * Data for the issue panel. Only this issue's own project is read: a project with no runs
 * gets an empty result and the panel shows setup steps, never another project's data.
 * `linked` = tests whose title mentions this issue key (e.g. "PROJ-12 checkout works").
 */
export async function getOverview({ projectKey, issueKey }) {
  const runs = await recentRuns(projectKey);
  if (runs.length === 0) {
    return { projectKey, issueKey, runs, tests: [], linked: [], impact: null };
  }

  const tests = await allTests(projectKey);
  const rank = { failing: 0, flaky: 1, stable: 2 };
  tests.sort((a, b) => rank[a.verdict] - rank[b.verdict] || b.flakeScore - a.flakeScore);

  const linked = issueKey
    ? tests.filter((t) => t.title.toUpperCase().includes(issueKey.toUpperCase()))
    : [];

  // Per-issue comparison against the baseline.
  const impact = issueKey ? await issueImpact(projectKey, issueKey, tests) : null;

  return { projectKey, issueKey, runs, tests, linked, impact };
}
