// Ingestion pipeline: authenticate -> parse -> store. Kept separate from the web trigger
// handler so each step can be tested and so the same logic can be reused by an upload UI later.
//
// Storage layout (Forge KVS; keys sort lexicographically, so prefixes work as indexes):
//   run:<project>:<startedAt>:<runId>          the run with compact per-test results
//   runidx:<project>:<issueKey>:<startedAt>:<runId>  -> run key   (runs of one issue, any repo;
//                                                 a run with several issue keys has one per key)
//   base:<project>:<repo>:<branch>:<startedAt>:<runId>
//                                              -> { runKey, commit, branch, startedAt }
//                                                 (baseline runs of one branch of one repo)
//   test:<project>:<testId>                    rolling stats + title for one test
//   pr:<project>:<repo>:<pr>                   { state, mergeCommit, updatedAt } (PR lifecycle)
//   owner:<project>:<testId>                   { issueKey, issueId, linkedFrom, createdAt } (who owns a failure)
// <repo> is the repo slug ("owner#name", or "default" when CI sends no repo); <branch> is the
// branch slug ("release/2.3" -> "release#2.3").
//
// Every function returns `{ outcome, ...details }`. `outcome` is one of the static response
// keys declared for the web trigger in manifest.yml; details only go to the logs.
import { timingSafeEqual, createHash } from 'node:crypto';
import { kvs, WhereConditions } from '@forge/kvs';
import { parsePlaywrightReport } from './parsers/playwright';
import { updateStats } from './stats';
import { verdictForRun } from './queries';
import {
  PROJECT_KEY_PATTERN, cleanText, isBaselineRun, compactExecution, chunk,
  cleanRepo, cleanBase, repoSlug, scopeTestId, hasTestResults,
  resolveIssueKeys, cleanPr, cleanUrl, branchSlug, cleanPrState, cleanBase as cleanCommit,
} from './runmeta';

const MAX_EXECUTIONS_PER_RUN = 500;

/** Constant-time token comparison. Fails closed when no token is configured. */
export function isAuthorized(headers, expectedToken) {
  if (!expectedToken) return false;
  // Header lookup is case-insensitive in practice (Forge lower-cases names), but check both forms.
  const provided = (headers && (headers['x-test-impact-token'] || headers['X-Test-Impact-Token'])) || [];
  const value = Array.isArray(provided) ? provided[0] : provided;
  if (typeof value !== 'string') return false;
  // Hash both sides first so timingSafeEqual always compares equal-length buffers.
  const a = createHash('sha256').update(value).digest();
  const b = createHash('sha256').update(expectedToken).digest();
  return timingSafeEqual(a, b);
}

/** Pick the first value of a query parameter (Forge passes each parameter as an array). */
function param(queryParameters, name) {
  const v = queryParameters && queryParameters[name];
  return Array.isArray(v) ? v[0] : v;
}

/** Stable id for a run, so re-posting the same report is a no-op instead of double counting. */
function makeRunId(projectKey, parsed, commit) {
  return createHash('sha256')
    .update(`${projectKey}|${parsed.source}|${parsed.startedAt}|${commit}|${JSON.stringify(parsed.counts)}`)
    .digest('hex')
    .slice(0, 16);
}

/**
 * Update per-test stats with batched storage calls (25 keys per call) instead of two calls
 * per test, so a large run finishes well inside the web trigger's 55 second limit.
 * Note: read-modify-write without locking; fine for one CI job per project at a time.
 */
async function updateAllStats(projectKey, executions, startedAt, repo) {
  for (const group of chunk(executions)) {
    const keys = group.map((e) => `test:${projectKey}:${e.testId}`);
    const existing = await kvs.batchGet(keys.map((key) => ({ key })));
    const byKey = new Map((existing.successfulKeys || []).map((item) => [item.key, item.value]));

    const writes = group.map((execution, i) => {
      const stats = updateStats(byKey.get(keys[i]) || null, execution, startedAt);
      // Keep the latest readable error for the panel; runs only store the signature.
      if (execution.errorMessage) stats.lastErrorMessage = execution.errorMessage;
      stats.repo = repo;
      return { key: keys[i], value: stats };
    });
    const result = await kvs.batchSet(writes);
    if (result.failedKeys && result.failedKeys.length > 0) {
      throw new Error(`Failed to store stats for ${result.failedKeys.length} tests`);
    }
  }
}

/** Validate the request, parse the report and store the run, its indexes and per-test stats. */
export async function ingestPlaywright({ body, queryParameters }) {
  const projectKey = param(queryParameters, 'project');
  if (!projectKey || !PROJECT_KEY_PATTERN.test(projectKey)) return { outcome: 'bad-project' };

  const branch = cleanText(param(queryParameters, 'branch'));
  const commit = cleanText(param(queryParameters, 'commit'));
  // Pull request context (optional): number, target branch, title and link.
  const prResult = cleanPr(param(queryParameters, 'pr'));
  if (prResult.error) return { outcome: prResult.error };
  const { pr } = prResult;
  const target = cleanText(param(queryParameters, 'target'));
  const title = cleanText(param(queryParameters, 'title'));
  const prUrl = cleanUrl(param(queryParameters, 'prurl'));

  // Issue keys from the explicit issue, the branch name and the PR title.
  const issueResult = resolveIssueKeys({
    projectKey, issue: cleanText(param(queryParameters, 'issue')), branch, title,
  });
  if (issueResult.error) return { outcome: issueResult.error };
  const { issueKeys } = issueResult;
  const issueKey = issueKeys[0] || null;
  const baseline = isBaselineRun({ baseline: param(queryParameters, 'baseline'), branch, issueKey, pr });
  // Which repo the run came from, and the commit its branch is based on (git merge-base).
  const repoResult = cleanRepo(param(queryParameters, 'repo'));
  if (repoResult.error) return { outcome: repoResult.error };
  const { repo } = repoResult;
  const baseResult = cleanBase(param(queryParameters, 'base'));
  if (baseResult.error) return { outcome: baseResult.error };
  const { base } = baseResult;

  let report;
  try {
    report = JSON.parse(body || '');
  } catch (e) {
    return { outcome: 'bad-json' };
  }

  let parsed;
  try {
    parsed = parsePlaywrightReport(report);
  } catch (e) {
    return { outcome: 'not-playwright', detail: e.message };
  }
  if (parsed.executions.length > MAX_EXECUTIONS_PER_RUN) return { outcome: 'too-large' };
  // Nothing ran (or everything was skipped): reject it instead of storing a run that would
  // replace the issue's real results and hide its problems. CI gets a 422 and can retry.
  if (!hasTestResults(parsed.executions)) return { outcome: 'empty-report', tests: parsed.executions.length };
  // Same spec file in two repos must not share stats.
  for (const execution of parsed.executions) execution.testId = scopeTestId(execution.testId, repo);

  const runId = makeRunId(projectKey, parsed, `${repo}|${commit}`);
  const runKey = `run:${projectKey}:${parsed.startedAt}:${runId}`;
  const run = {
    runId,
    projectKey,
    repo,
    source: parsed.source,
    branch,
    commit,
    base,
    pr,
    target,
    title,
    prUrl,
    issueKey,
    issueKeys,
    baseline,
    startedAt: parsed.startedAt,
    durationMs: parsed.durationMs,
    counts: parsed.counts,
    executions: parsed.executions.map(compactExecution),
  };

  try {
    // FAIL_IF_EXISTS turns a re-post of the same report into a no-op.
    await kvs.set(runKey, run, { keyPolicy: 'FAIL_IF_EXISTS' });
  } catch (e) {
    return { outcome: 'duplicate', runId };
  }

  // Small index entries let the diff engine read only the runs it needs.
  const indexes = [];
  for (const key of issueKeys) {
    indexes.push({ key: `runidx:${projectKey}:${key}:${parsed.startedAt}:${runId}`, value: runKey });
  }
  if (baseline) {
    indexes.push({
      key: `base:${projectKey}:${repoSlug(repo)}:${branchSlug(branch)}:${parsed.startedAt}:${runId}`,
      value: { runKey, commit, branch, startedAt: parsed.startedAt },
    });
  }
  if (indexes.length > 0) await kvs.batchSet(indexes);

  await updateAllStats(projectKey, parsed.executions, parsed.startedAt, repo);

  // Merge-gate verdict for CI: did this PR (with its other runs on the same base) make tests
  // worse than the target branch? Both answers are 201 (the report was stored); only the body
  // differs, so a separate CI gate step can fail on "introduced" without confusing it with an
  // upload error. If the verdict cannot be worked out, answer plain "created" (no verdict)
  // rather than guessing "clean".
  let outcome = 'created';
  let verdict = null;
  try {
    verdict = await verdictForRun(projectKey, run);
    if (verdict) outcome = verdict.introducedCount > 0 ? 'created-introduced' : 'created-clean';
  } catch (e) {
    console.error('Verdict failed', e);
  }

  return {
    outcome, runId, repo, base, pr, target, issueKeys, baseline, verdict, counts: parsed.counts, tests: parsed.executions.length,
  };
}

/**
 * Record a pull request's lifecycle: CI posts this when a PR is closed, merged or reopened.
 *   POST <url>/pr-event?project=ESHOP&repo=owner/name&pr=42&state=merged&merge=<sha>
 * Closed PRs drop out of the issue panel (an abandoned approach is not this issue's result);
 * merged PRs are shown as landed. No PR record means the PR is open. No report body is needed.
 */
export async function recordPrEvent({ queryParameters }) {
  const projectKey = param(queryParameters, 'project');
  if (!projectKey || !PROJECT_KEY_PATTERN.test(projectKey)) return { outcome: 'bad-project' };
  const repoResult = cleanRepo(param(queryParameters, 'repo'));
  if (repoResult.error) return { outcome: repoResult.error };
  const prResult = cleanPr(param(queryParameters, 'pr'));
  if (prResult.error || !prResult.pr) return { outcome: 'bad-pr' };
  const stateResult = cleanPrState(param(queryParameters, 'state'));
  if (stateResult.error) return { outcome: stateResult.error };
  // The merge commit (optional, merged PRs only) lets the panel say whether the target branch
  // has already tested the landed change. An invalid id is ignored rather than rejected.
  const mergeCommit = stateResult.state === 'merged' ? cleanCommit(param(queryParameters, 'merge')).base || null : null;

  const key = `pr:${projectKey}:${repoSlug(repoResult.repo)}:${prResult.pr}`;
  await kvs.set(key, { state: stateResult.state, mergeCommit, updatedAt: new Date().toISOString() });
  return { outcome: 'pr-updated', key, state: stateResult.state, mergeCommit };
}

/** List every key under a prefix (100 per page, the KVS maximum). */
async function listKeys(prefix) {
  const keys = [];
  let cursor;
  do {
    let query = kvs.query().where('key', WhereConditions.beginsWith(prefix)).limit(100);
    if (cursor) query = query.cursor(cursor);
    const page = await query.getMany();
    keys.push(...page.results.map((r) => r.key));
    cursor = page.nextCursor;
  } while (cursor);
  return keys;
}

/**
 * Delete all stored data for one project (runs, indexes, test stats). Used to reset demo
 * data; protected by the same token as ingestion. POST <url>/reset?project=ESHOP
 */
export async function resetProject({ queryParameters }) {
  const projectKey = param(queryParameters, 'project');
  if (!projectKey || !PROJECT_KEY_PATTERN.test(projectKey)) return { outcome: 'bad-project' };

  let deleted = 0;
  for (const prefix of ['run:', 'runidx:', 'base:', 'test:', 'pr:', 'owner:']) {
    const keys = await listKeys(`${prefix}${projectKey}:`);
    for (const group of chunk(keys)) {
      await kvs.batchDelete(group.map((key) => ({ key })));
      deleted += group.length;
    }
  }
  return { outcome: 'reset', projectKey, deleted };
}
