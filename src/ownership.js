// Failure ownership (design piece F), Forge side: reads storage and Jira, then uses the pure
// rules in ./owner.js. Called by the issue panel through resolvers.
import api, { route } from '@forge/api';
import { kvs, WhereConditions } from '@forge/kvs';
import { chunk, repoSlug, DEFAULT_REPO } from './runmeta';
import { failureStreak, landedBy, originSentence, bugDraft, existingBugJql, ownerKey, TEST_ID_PATTERN } from './owner';

const HISTORY_RUNS = 30; // baseline runs read to find where a failure started

/** All { key, value } entries under a prefix, 100 per page, capped so one call stays fast. */
async function listEntries(prefix, cap = 300) {
  const items = [];
  let cursor;
  do {
    let query = kvs.query().where('key', WhereConditions.beginsWith(prefix)).limit(100);
    if (cursor) query = query.cursor(cursor);
    const page = await query.getMany();
    items.push(...page.results);
    cursor = page.nextCursor;
  } while (cursor && items.length < cap);
  return items;
}

/** Map of testId -> owner record { issueKey, issueId, linkedFrom, createdAt } for a project. */
export async function listOwners(projectKey) {
  const entries = await listEntries(`owner:${projectKey}:`);
  return new Map(entries.map((e) => [e.key.slice(`owner:${projectKey}:`.length), e.value]));
}

/**
 * Baseline runs of the repo's most recently tested baseline branch (usually main), newest
 * HISTORY_RUNS of them. Returns { branch, runs }.
 */
async function latestBaselineHistory(projectKey, repo) {
  const entries = (await listEntries(`base:${projectKey}:${repoSlug(repo)}:`, 1000)).map((e) => e.value);
  if (entries.length === 0) return { branch: null, runs: [] };
  entries.sort((a, b) => String(a.startedAt).localeCompare(String(b.startedAt)));
  const branch = entries.at(-1).branch || null;
  const keys = entries.filter((e) => (e.branch || null) === branch).slice(-HISTORY_RUNS).map((e) => e.runKey);
  const runs = [];
  for (const group of chunk(keys)) {
    const result = await kvs.batchGet(group.map((key) => ({ key })));
    runs.push(...(result.successfulKeys || []).map((item) => item.value));
  }
  return { branch, runs };
}

/**
 * Merged pull requests of a repo, with the issue keys, title and link taken from their runs.
 * Returns [{ repo, pr, mergeCommit, issueKeys, prTitle, prUrl }].
 */
async function mergedPrs(projectKey, repo) {
  const states = await listEntries(`pr:${projectKey}:${repoSlug(repo)}:`);
  const merged = states
    .filter((e) => e.value.state === 'merged' && e.value.mergeCommit)
    .map((e) => ({ repo, pr: Number(e.key.split(':').at(-1)), mergeCommit: e.value.mergeCommit }));
  if (merged.length === 0) return [];
  const runs = (await listEntries(`run:${projectKey}:`)).map((e) => e.value);
  return merged.map((p) => {
    const prRun = runs.find((r) => (r.repo || DEFAULT_REPO) === repo && r.pr === p.pr);
    return {
      ...p,
      issueKeys: prRun ? prRun.issueKeys || [] : [],
      prTitle: prRun ? prRun.title || null : null,
      prUrl: prRun ? prRun.prUrl || null : null,
    };
  });
}

/**
 * Everything the panel needs to offer "Create bug" for one test:
 *  - owner:   the issue that already owns it (then no Bug is drafted)
 *  - origin:  one sentence on where the failure came from
 *  - landed:  the merged PR that probably caused it, when we can tell
 *  - draft:   summary, ADF description and labels for Jira's create dialog
 *  - searchJql: JQL the panel runs (as the user) to find open Bugs filed earlier for this test
 */
export async function getFailureOwner({ projectKey, issueKey, testId }) {
  if (!TEST_ID_PATTERN.test(String(testId || ''))) return { error: 'bad-test' };
  const test = await kvs.get(`test:${projectKey}:${testId}`);
  if (!test) return { error: 'unknown-test' };

  const owner = await kvs.get(ownerKey(projectKey, testId));
  const repo = test.repo || DEFAULT_REPO;
  const { branch, runs } = await latestBaselineHistory(projectKey, repo);
  const streak = failureStreak(runs, testId);
  const landed = landedBy(streak, streak ? await mergedPrs(projectKey, repo) : []);
  const testInfo = {
    testId, title: test.title, file: test.file, repo,
    lastErrorMessage: test.lastErrorMessage || null, lastErrorSignature: test.lastErrorSignature || null,
  };
  return {
    test: testInfo,
    owner: owner || null,
    branch,
    failingOnBaseline: Boolean(streak),
    streak,
    landed,
    origin: originSentence(streak, landed, branch),
    draft: bugDraft({ test: testInfo, branch, streak, landed, sourceIssueKey: issueKey }),
    searchJql: existingBugJql(projectKey, test.title),
  };
}

/**
 * Remember that `ownerIssue` (key or id) owns the test. The issue is read as the current user,
 * so it must exist, the user must be allowed to see it, and it must be in this project.
 */
export async function recordFailureOwner({ projectKey, issueKey, testId, ownerIssue }) {
  if (!TEST_ID_PATTERN.test(String(testId || ''))) return { error: 'bad-test' };
  if (!/^([A-Z][A-Z0-9_]+-[1-9][0-9]*|[1-9][0-9]*)$/.test(String(ownerIssue || ''))) return { error: 'bad-issue' };
  if (!(await kvs.get(`test:${projectKey}:${testId}`))) return { error: 'unknown-test' };

  const response = await api.asUser().requestJira(route`/rest/api/3/issue/${ownerIssue}?fields=project`);
  if (!response.ok) return { error: 'issue-not-found' };
  const issue = await response.json();
  if (!issue.fields || !issue.fields.project || issue.fields.project.key !== projectKey) {
    return { error: 'other-project' };
  }
  const record = { issueKey: issue.key, issueId: issue.id, linkedFrom: issueKey || null, createdAt: new Date().toISOString() };
  await kvs.set(ownerKey(projectKey, testId), record);
  return { owner: record };
}
