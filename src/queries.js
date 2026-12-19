// Read side: loads stored runs and per-test stats for the issue panel.
import { kvs, WhereConditions } from '@forge/kvs';
import { verdictFor } from './stats';
import { compareRuns, chooseBaseline, currentCandidateRuns, applyPrStates } from './diff';
import { chunk, repoSlug, branchSlug, sameCommit, DEFAULT_REPO } from './runmeta';
import { listOwners } from './ownership';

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
 * Baseline index entries for one repo: of one branch when `target` is known (a pull request
 * into release/2.3 compares with release/2.3), otherwise of every baseline branch of the repo.
 */
async function baselineEntries(projectKey, repo, target) {
  const prefix = target
    ? `base:${projectKey}:${repoSlug(repo)}:${branchSlug(target)}:`
    : `base:${projectKey}:${repoSlug(repo)}:`;
  return (await listEntries(prefix)).map((e) => ({
    runKey: e.value.runKey,
    commit: e.value.commit,
    startedAt: e.value.startedAt || startedAtFromIndexKey(e.key, prefix),
  }));
}

/** Key that groups runs: the same repo and pull request (or no PR: pushed-branch runs of a repo). */
function groupKey(run) {
  return `${run.repo || DEFAULT_REPO}|${run.pr || ''}`;
}

/**
 * Compare one group of runs (same repo and PR) with its target branch:
 *  - candidate = the group's runs on its current base (see currentCandidateRuns)
 *  - baseline  = the target branch's runs of that base commit (see chooseBaseline)
 * Used by the issue panel and by the merge-gate verdict returned to CI.
 */
async function compareGroup(projectKey, runs, titles = new Map()) {
  const current = currentCandidateRuns(runs);
  const latest = current.runs.at(-1);
  const repo = latest.repo || DEFAULT_REPO;
  const target = latest.target || null;
  const entries = await baselineEntries(projectKey, repo, target);
  const chosen = chooseBaseline(entries, current.runs, current.base);
  const baselineRuns = await loadRuns(chosen.entries.map((e) => e.runKey));
  return {
    repo,
    pr: latest.pr || null,
    prUrl: latest.prUrl || null,
    prTitle: latest.title || null,
    branch: latest.branch || null,
    target,
    base: current.base,
    olderRuns: current.olderRuns,
    baselineMatch: chosen.match,
    baselineFallback: chosen.fallback,
    // Commits the target branch has runs for: used to say whether a merged PR's change has
    // been tested on the target yet.
    testedCommits: entries.map((e) => e.commit).filter(Boolean),
    ...compareRuns({ baselineRuns, candidateRuns: current.runs, titles }),
  };
}

/**
 * Merge-gate verdict for a run CI just posted: does its pull request (or pushed branch) make
 * tests worse than the target branch? The whole group is judged (the PR's runs on its current
 * base), the same way the issue panel judges it, so CI and Jira never disagree.
 * Returns { introducedCount } or null for baseline runs, which are not gated.
 */
export async function verdictForRun(projectKey, run) {
  if (run.baseline) return null;
  let runs = [run];
  const issueKey = (run.issueKeys || [])[0];
  if (issueKey) {
    const index = await listEntries(`runidx:${projectKey}:${issueKey}:`);
    const loaded = await loadRuns(index.map((e) => e.value));
    const same = loaded.filter((r) => groupKey(r) === groupKey(run));
    // The run was stored just before this call; include it even if the read missed it.
    runs = same.some((r) => r.runId === run.runId) ? same : [...same, run];
  }
  const result = await compareGroup(projectKey, runs);
  return { introducedCount: result.introducedCount, baselineMatch: result.baselineMatch };
}

/**
 * Compare an issue's runs with their target branch. Runs are grouped by repo and pull request,
 * because one story can span several repos and several PRs (or a PR and its replacement).
 * Runs without a PR (CI on pushed branches) form one group per repo. Per group:
 *  - candidate = the group's runs on its current base (see currentCandidateRuns)
 *  - baseline  = the target branch's runs of that base commit (see chooseBaseline)
 * Only the needed runs are loaded. Returns null when the issue has no runs yet.
 */
export async function issueImpact(projectKey, issueKey, tests) {
  const candIndex = await listEntries(`runidx:${projectKey}:${issueKey}:`);
  if (candIndex.length === 0) return null;
  const allCandidates = await loadRuns(candIndex.map((e) => e.value));

  const groups = new Map();
  for (const run of allCandidates) {
    groups.set(groupKey(run), [...(groups.get(groupKey(run)) || []), run]);
  }

  const titles = new Map(tests.map((t) => [t.testId, { title: t.title, file: t.file }]));
  const results = [];
  for (const runs of groups.values()) results.push(await compareGroup(projectKey, runs, titles));
  results.sort((a, b) => a.repo.localeCompare(b.repo) || (a.pr || 0) - (b.pr || 0));

  // Pull request lifecycle: closed PRs drop out, merged PRs are marked as landed.
  const prKeys = results.filter((g) => g.pr).map((g) => `pr:${projectKey}:${repoSlug(g.repo)}:${g.pr}`);
  const states = new Map();
  for (const batch of chunk(prKeys)) {
    const found = await kvs.batchGet(batch.map((key) => ({ key })));
    for (const item of found.successfulKeys || []) {
      const [, , slug, pr] = item.key.split(':');
      states.set(`${slug.replace('#', '/')}|${pr}`, item.value);
    }
  }
  const { active, closed, introducedCount } = applyPrStates(results, states);
  const shown = active.map(({ testedCommits, ...g }) => ({
    ...g,
    landedTested: Boolean(g.mergeCommit && testedCommits.some((c) => sameCommit(c, g.mergeCommit))),
  }));
  return {
    groups: shown,
    closed,
    repoCount: new Set(shown.map((g) => g.repo)).size,
    prCount: shown.filter((g) => g.pr).length,
    introducedCount,
  };
}

/** Newest runs for a project, without the per-test details (those can be large). */
async function recentRuns(projectKey, limit = 8) {
  const runs = await listByPrefix(`run:${projectKey}:`);
  return runs
    .sort((a, b) => String(a.startedAt).localeCompare(String(b.startedAt)))
    .slice(-limit)
    .reverse()
    .map(({ runId, repo, startedAt, branch, commit, base, pr, target, issueKey, issueKeys, baseline, counts, durationMs }) => ({
      runId, repo: repo || DEFAULT_REPO, startedAt, branch, commit, base: base || null,
      pr: pr || null, target: target || null,
      issueKey: issueKey || null, issueKeys: issueKeys || (issueKey ? [issueKey] : []),
      baseline: Boolean(baseline), counts, durationMs,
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
    return { projectKey, issueKey, runs, tests: [], linked: [], impact: null, owned: [] };
  }

  const tests = await allTests(projectKey);
  const rank = { failing: 0, flaky: 1, stable: 2 };
  tests.sort((a, b) => rank[a.verdict] - rank[b.verdict] || b.flakeScore - a.flakeScore);

  const linked = issueKey
    ? tests.filter((t) => t.title.toUpperCase().includes(issueKey.toUpperCase()))
    : [];

  // Per-issue comparison against the baseline.
  const impact = issueKey ? await issueImpact(projectKey, issueKey, tests) : null;

  // Failure ownership (piece F): which issue owns each failing test, so the panel shows
  // "Owned by ESHOP-7" instead of "Create bug", and an owning issue lists its tests.
  const ownerMap = await listOwners(projectKey);
  for (const t of tests) t.owner = ownerMap.has(t.testId) ? ownerMap.get(t.testId).issueKey : null;
  const owned = issueKey ? tests.filter((t) => t.owner === issueKey) : [];

  return { projectKey, issueKey, runs, tests, linked, impact, owned };
}
