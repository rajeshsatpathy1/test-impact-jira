// Rovo agent actions (design piece F3). Rovo calls these Forge functions when the Test Impact
// agent decides it needs data or the user asks it to create a Bug.
//
// Trust rules:
//  - Project and issue come from payload.context.jira, which Jira fills in deterministically
//    when the chat runs on an issue. Inputs typed by the model are only used to pick a test.
//  - Outside an issue, an issue key from the input is accepted only after reading that issue
//    as the current user (so they must be allowed to see it); its project is then used.
//  - Jira calls run as the current user (asUser), so Jira's own permissions apply.
import api, { route } from '@forge/api';
import { kvs, WhereConditions } from '@forge/kvs';
import { getFailureOwner, listTests, searchExistingBugs, createBugForTest } from './ownership';
import { matchTests, TEST_ID_PATTERN } from './owner';
import { issueImpact } from './queries';
import { cleanReleaseName, releaseSearches, issueReleaseStatus, releaseSummary, MAX_RELEASE_ISSUES } from './release';

const ISSUE_KEY = /^[A-Z][A-Z0-9_]+-[1-9][0-9]*$/;
const PROJECT_KEY = /^[A-Z][A-Z0-9_]+$/;

/** Work out which project (and issue) this request is about. */
async function scope(payload) {
  const jira = (payload && payload.context && payload.context.jira) || {};
  const contextIssue = ISSUE_KEY.test(String(jira.issueKey || '')) ? String(jira.issueKey) : null;
  if (jira.projectKey) return { projectKey: String(jira.projectKey), issueKey: contextIssue };

  const typed = String((payload && payload.issueKey) || '').trim().toUpperCase();
  if (!ISSUE_KEY.test(typed)) return { error: 'Open a Jira issue first, or tell me the issue key (like ESHOP-1).' };
  const response = await api.asUser().requestJira(route`/rest/api/3/issue/${typed}?fields=project`);
  if (!response.ok) return { error: `I can't open ${typed}: it doesn't exist or you can't see it.` };
  const issue = await response.json();
  return { projectKey: issue.fields.project.key, issueKey: issue.key };
}

/** True when Test Impact has any results stored for the project. */
async function hasData(projectKey) {
  const page = await kvs.query().where('key', WhereConditions.beginsWith(`test:${projectKey}:`)).limit(1).getMany();
  return page.results.length > 0;
}

/** Pick one test from what the model passed: an id, or title words. */
async function resolveTest(projectKey, query) {
  const tests = await listTests(projectKey);
  const matches = matchTests(tests, query);
  if (matches.length === 0) return { error: `No test matches "${query}". Use list-failing-tests to see the test names.` };
  if (matches.length > 1 && !TEST_ID_PATTERN.test(String(query))) {
    return { ambiguous: matches.slice(0, 5).map((t) => ({ testId: t.testId, title: t.title, verdict: t.verdict })) };
  }
  return { test: matches[0], tests };
}

/**
 * Action list-failing-tests (GET): the project's failing and flaky tests, with owners.
 */
export async function listFailingTests(payload) {
  const where = await scope(payload);
  if (where.error) return { error: where.error };
  if (!(await hasData(where.projectKey))) return { projectKey: where.projectKey, message: 'No test results have been reported for this project yet.' };
  const tests = (await listTests(where.projectKey)).filter((t) => t.verdict !== 'stable');
  return {
    projectKey: where.projectKey,
    issueKey: where.issueKey,
    count: tests.length,
    tests: tests.slice(0, 25).map(({ testId, title, verdict, flakeScore, runs, owner, previousOwner, repo }) =>
      ({ testId, title, verdict, flakeScore, runs, owner, previousOwner, repo })),
  };
}

/**
 * Action get-test-failure (GET): everything known about one failing test: where the failure
 * came from, the error, open Bugs that may already track it, and other failing tests with the
 * same error (likely the same cause).
 */
export async function getTestFailure(payload) {
  const where = await scope(payload);
  if (where.error) return { error: where.error };
  const picked = await resolveTest(where.projectKey, payload && payload.test);
  if (picked.error || picked.ambiguous) return picked;

  const info = await getFailureOwner({ projectKey: where.projectKey, issueKey: where.issueKey, testId: picked.test.testId });
  if (info.error) return { error: info.error };
  const signature = picked.test.lastErrorSignature;
  const sameError = signature
    ? picked.tests
      .filter((t) => t.testId !== picked.test.testId && t.verdict !== 'stable' && t.lastErrorSignature === signature)
      .map(({ testId, title, owner }) => ({ testId, title, owner }))
    : [];
  return {
    projectKey: where.projectKey,
    viewingIssue: where.issueKey,
    test: { ...info.test, verdict: picked.test.verdict, flakeScore: picked.test.flakeScore, runs: picked.test.runs },
    owner: info.owner ? info.owner.issueKey : null,
    previousOwner: info.previousOwner, // a Bug that owned it but is done, while the test still fails
    branch: info.branch,
    failingOnTargetBranch: info.failingOnBaseline,
    origin: info.origin,
    firstBadRun: info.streak ? info.streak.since : null,
    lastGoodRun: info.streak ? info.streak.lastGood : null,
    suspectedPullRequest: info.landed
      ? { repo: info.landed.repo, pr: info.landed.pr, url: info.landed.prUrl, title: info.landed.prTitle, issueKeys: info.landed.issueKeys }
      : null,
    existingBugs: info.owner ? [] : await searchExistingBugs(info.searchJql),
    sameErrorTests: sameError,
    draftSummary: info.draft.summary,
  };
}

/**
 * Action create-bug-for-test (CREATE): file the Bug as the user, link it to the issue they are
 * on, and make it the test's owner. The agent must show the draft and get a yes first.
 */
export async function createBugForTestAction(payload) {
  const where = await scope(payload);
  if (where.error) return { error: where.error };
  // Rovo may pass booleans as strings, so accept true or "true".
  if (!payload || String(payload.confirmed) !== 'true') {
    return { error: 'Not created: show the user the draft (summary and notes) and ask them to confirm, then call again with confirmed = true.' };
  }
  const picked = await resolveTest(where.projectKey, payload.test);
  if (picked.error || picked.ambiguous) return picked;
  const result = await createBugForTest({
    projectKey: where.projectKey,
    issueKey: where.issueKey,
    testId: picked.test.testId,
    summary: payload.summary,
    notes: payload.notes,
  });
  if (result.error === 'already-owned') return { error: `Not created: ${result.owner} already owns this test.` };
  if (result.error) return { error: `Not created (${result.error}${result.status ? `, Jira answered ${result.status}` : ''}).` };
  return { created: result.created, linkedTo: result.linkedTo, test: picked.test.title };
}

/**
 * Which project a release question is about: the one the chat is open in, else a project key the
 * user typed (read as the user first, so they must be allowed to see it), else an issue key.
 */
async function releaseProject(payload) {
  const jira = (payload && payload.context && payload.context.jira) || {};
  if (jira.projectKey) return { projectKey: String(jira.projectKey) };
  const typed = String((payload && payload.projectKey) || '').trim().toUpperCase();
  if (PROJECT_KEY.test(typed)) {
    const response = await api.asUser().requestJira(route`/rest/api/3/project/${typed}`);
    if (!response.ok) return { error: `I can't open project ${typed}: it doesn't exist or you can't see it.` };
    return { projectKey: typed };
  }
  const where = await scope(payload);
  if (where.error) return { error: 'Tell me the Jira project key (like ESHOP), or open an issue in that project first.' };
  return { projectKey: where.projectKey };
}

/** Search issues as the current user. Returns { issues } or { invalid } when Jira rejects the JQL. */
async function searchIssues(jql) {
  const response = await api.asUser().requestJira(route`/rest/api/3/search/jql`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jql, fields: ['summary', 'status'], maxResults: MAX_RELEASE_ISSUES + 1 }),
  });
  // 400 = the JQL names a fix version that doesn't exist in the project.
  if (response.status === 400) return { invalid: true };
  if (!response.ok) return { error: `Jira search failed (${response.status}).` };
  const body = await response.json();
  return {
    issues: (body.issues || []).map((i) => ({
      key: i.key,
      summary: i.fields && i.fields.summary,
      status: i.fields && i.fields.status && i.fields.status.name,
    })),
  };
}

/**
 * Action get-release-status (GET): for a release (a fix version, or else a label), each issue's
 * Test Impact verdict - introduced regressions, failures inherited from the target branch, clean,
 * or no test runs - plus counts and an overall readiness the agent explains.
 */
export async function getReleaseStatus(payload) {
  const release = cleanReleaseName(payload && payload.release);
  if (!release) return { error: 'Tell me the release: a fix version name (like "Spring sale") or a label.' };
  const where = await releaseProject(payload);
  if (where.error) return { error: where.error };

  let found = null;
  for (const search of releaseSearches(where.projectKey, release)) {
    const result = await searchIssues(search.jql);
    if (result.error) return { error: result.error };
    if (!result.invalid && result.issues.length > 0) {
      found = { matchedBy: search.matchedBy, issues: result.issues };
      break;
    }
  }
  if (!found) {
    return {
      projectKey: where.projectKey,
      release,
      message: `No issues in ${where.projectKey} have the fix version or label "${release}" (or you can't see them).`,
    };
  }

  const truncated = found.issues.length > MAX_RELEASE_ISSUES;
  const issues = found.issues.slice(0, MAX_RELEASE_ISSUES);
  const tests = await listTests(where.projectKey);
  const owners = new Map(tests.filter((t) => t.owner).map((t) => [t.testId, t.owner]));
  const rows = [];
  for (const issue of issues) {
    const impact = await issueImpact(where.projectKey, issue.key, tests);
    rows.push(issueReleaseStatus(issue, impact, owners));
  }
  return {
    projectKey: where.projectKey,
    release,
    matchedBy: found.matchedBy,
    truncated,
    ...releaseSummary(rows),
    issues: rows,
  };
}
