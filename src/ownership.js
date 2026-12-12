// Failure ownership (design piece F), Forge side: reads storage and Jira, then uses the pure
// rules in ./owner.js. Called by the issue panel through resolvers.
import api, { route } from '@forge/api';
import { kvs, WhereConditions } from '@forge/kvs';
import { chunk, repoSlug, DEFAULT_REPO } from './runmeta';
import { verdictFor } from './stats';
import {
  failureStreak, landedBy, originSentence, bugDraft, existingBugJql, ownerKey, TEST_ID_PATTERN, BUG_LABEL,
} from './owner';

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
 * True when the issue is in a "done" status. Read as the current user; when the issue can't be
 * read (deleted, or the user can't see it) it is treated as done, so a new owner can be set.
 */
async function isDoneAsUser(issueKey) {
  const response = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}?fields=status`);
  if (!response.ok) return true;
  const issue = await response.json();
  const category = issue.fields && issue.fields.status && issue.fields.status.statusCategory;
  return Boolean(category && category.key === 'done');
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

  const stored = await kvs.get(ownerKey(projectKey, testId));
  // An owner whose Bug is done no longer owns the failure: offer a new owner instead.
  const owner = stored && !(await isDoneAsUser(stored.issueKey)) ? stored : null;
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
    previousOwner: stored && !owner ? stored.issueKey : null,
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

/**
 * Every test of a project with its plain verdict (failing, flaky, stable) and owner, for the
 * Rovo agent's "what is failing?" question. Error text is cut short to keep answers small.
 */
export async function listTests(projectKey) {
  const [entries, owners] = await Promise.all([listEntries(`test:${projectKey}:`, 1000), listOwners(projectKey)]);
  const done = await doneIssueKeysAsUser([...owners.values()].map((o) => o.issueKey));
  return entries.map(({ value: t }) => ({
    testId: t.testId,
    title: t.title,
    file: t.file || null,
    repo: t.repo || DEFAULT_REPO,
    verdict: verdictFor(t),
    flakeScore: t.flakeScore || 0,
    runs: t.runs,
    lastErrorSignature: t.lastErrorSignature ? String(t.lastErrorSignature).slice(0, 300) : null,
    // A Bug that is done no longer owns the failure.
    owner: owners.has(t.testId) && !done.has(owners.get(t.testId).issueKey) ? owners.get(t.testId).issueKey : null,
    previousOwner: owners.has(t.testId) && done.has(owners.get(t.testId).issueKey) ? owners.get(t.testId).issueKey : null,
  }));
}

/** Which of these issue keys are in a done status, in one JQL search as the current user. */
export async function doneIssueKeysAsUser(keys) {
  const valid = [...new Set(keys)].filter((k) => /^[A-Z][A-Z0-9_]+-[1-9][0-9]*$/.test(String(k))).slice(0, 100);
  if (valid.length === 0) return new Set();
  const response = await api.asUser().requestJira(route`/rest/api/3/search/jql`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jql: `key in (${valid.join(',')}) AND statusCategory = Done`, fields: ['status'], maxResults: 100 }),
  });
  if (!response.ok) return new Set();
  const data = await response.json();
  return new Set((data.issues || []).map((i) => i.key));
}

/** Open Bugs that may already track a test, searched as the current user (JQL from owner.js). */
export async function searchExistingBugs(jql) {
  const response = await api.asUser().requestJira(route`/rest/api/3/search/jql`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jql, fields: ['summary', 'status'], maxResults: 5 }),
  });
  if (!response.ok) return [];
  const data = await response.json();
  return (data.issues || []).map((i) => ({ key: i.key, summary: i.fields.summary, status: i.fields.status && i.fields.status.name }));
}

/** The project's Bug issue type id (or Task when there is no Bug type), read as the user. */
async function bugTypeIdAsUser(projectKey) {
  const response = await api.asUser().requestJira(route`/rest/api/3/issue/createmeta/${projectKey}/issuetypes?maxResults=50`);
  if (!response.ok) return null;
  const data = await response.json();
  const types = data.issueTypes || data.values || [];
  const pick = types.find((t) => t.name === 'Bug') || types.find((t) => t.name === 'Task') || types.find((t) => !t.subtask);
  return pick ? pick.id : null;
}

/**
 * Create a Bug for a failing test as the current user (used by the Rovo agent after the user
 * confirms), link it to the issue the user is on, and store it as the test's owner.
 * Refuses when the test already has an owner, so the agent cannot file duplicates.
 */
export async function createBugForTest({ projectKey, issueKey, testId, summary, notes }) {
  const info = await getFailureOwner({ projectKey, issueKey, testId });
  if (info.error) return info;
  if (info.owner) return { error: 'already-owned', owner: info.owner.issueKey };

  const issueTypeId = await bugTypeIdAsUser(projectKey);
  if (!issueTypeId) return { error: 'no-issue-type' };
  const draft = bugDraft({
    test: info.test, branch: info.branch, streak: info.streak, landed: info.landed, sourceIssueKey: issueKey, notes,
  });
  const cleanSummary = String(summary || '').replace(/\s+/g, ' ').trim().slice(0, 255);
  const created = await api.asUser().requestJira(route`/rest/api/3/issue`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fields: {
        project: { key: projectKey },
        issuetype: { id: issueTypeId },
        summary: cleanSummary || draft.summary,
        description: draft.description,
        labels: [BUG_LABEL],
      },
    }),
  });
  if (!created.ok) return { error: 'create-failed', status: created.status };
  const bug = await created.json();

  // Relate the new Bug to the issue the user is on. A failed link does not undo the Bug.
  let linked = false;
  if (issueKey) {
    const link = await api.asUser().requestJira(route`/rest/api/3/issueLink`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: { name: 'Relates' }, inwardIssue: { key: issueKey }, outwardIssue: { key: bug.key } }),
    });
    linked = link.ok;
  }
  const record = { issueKey: bug.key, issueId: bug.id, linkedFrom: issueKey || null, createdAt: new Date().toISOString(), via: 'rovo' };
  await kvs.set(ownerKey(projectKey, testId), record);
  return { created: bug.key, linkedTo: linked ? issueKey : null };
}
