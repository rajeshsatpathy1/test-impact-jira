// Release status (Rovo action get-release-status): pure helpers, no Forge calls, so they can be
// unit-tested. The action in agent.js finds the release's issues and calls issueImpact for each;
// these functions build the search and turn each issue's comparison into a short status.

export const MAX_RELEASE_ISSUES = 50;
const MAX_TESTS_PER_ISSUE = 10;

/** Release names as users type them: a fix version ("Spring sale 2.4") or a label ("spring-sale"). */
export function cleanReleaseName(value) {
  const name = String(value || '').trim();
  if (!name || name.length > 255) return null;
  // Quotes and backslashes are escaped by jqlString; control characters are never valid here.
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f]/.test(name)) return null;
  return name;
}

/** A JQL string literal: quoted, with backslashes and double quotes escaped. */
export function jqlString(value) {
  return `"${String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

/**
 * The searches to try, in order: the fix version first, then the label (labels can't contain
 * spaces, so a name with spaces is only tried as a fix version).
 */
export function releaseSearches(projectKey, release) {
  const project = `project = ${jqlString(projectKey)}`;
  const searches = [{ matchedBy: 'fixVersion', jql: `${project} AND fixVersion = ${jqlString(release)} ORDER BY key ASC` }];
  if (!/\s/.test(release)) {
    searches.push({ matchedBy: 'label', jql: `${project} AND labels = ${jqlString(release)} ORDER BY key ASC` });
  }
  return searches;
}

const brief = (t) => ({ title: t.title, verdict: t.verdict, lowEvidence: Boolean(t.lowEvidence) });

/**
 * One issue's status from its comparison (the issue panel's issueImpact result, or null when the
 * issue has no runs). `owners` maps testId -> owning issue key (open owners only).
 *  - introduced: the issue's change made tests worse than the target branch
 *  - inherited-failures: tests fail on the change, but they failed on the target branch too
 *  - clean: tested, nothing worse and nothing failing
 *  - no-runs: CI never reported a run for this issue
 */
export function issueReleaseStatus(issue, impact, owners = new Map()) {
  const base = {
    key: issue.key,
    summary: issue.summary,
    issueStatus: issue.status,
  };
  if (!impact || !impact.groups || impact.groups.length === 0) {
    return { ...base, verdict: 'no-runs', introduced: [], inherited: [], pullRequests: [], unownedFailures: 0 };
  }
  const allTests = impact.groups.flatMap((g) => g.tests || []);
  const introduced = allTests.filter((t) => t.introduced);
  const inherited = allTests.filter((t) => !t.introduced && t.candidate !== 'stable' && t.baseline && t.baseline !== 'stable');
  const failing = [...introduced, ...inherited];
  const unowned = new Set(failing.filter((t) => !owners.has(t.testId)).map((t) => t.testId));

  let verdict = 'clean';
  if (introduced.length > 0) verdict = 'introduced';
  else if (inherited.length > 0) verdict = 'inherited-failures';

  return {
    ...base,
    verdict,
    introduced: introduced.slice(0, MAX_TESTS_PER_ISSUE).map(brief),
    inherited: inherited.slice(0, MAX_TESTS_PER_ISSUE).map(brief),
    pullRequests: impact.groups
      .filter((g) => g.pr)
      .map((g) => ({ repo: g.repo, pr: g.pr, state: g.prState || 'open', url: g.prUrl || null })),
    unownedFailures: unowned.size,
  };
}

/** Counts for the whole release, and the overall call the agent should explain. */
export function releaseSummary(rows) {
  const count = (v) => rows.filter((r) => r.verdict === v).length;
  const counts = {
    issues: rows.length,
    introduced: count('introduced'),
    inheritedFailures: count('inherited-failures'),
    clean: count('clean'),
    noRuns: count('no-runs'),
  };
  let readiness = 'ready';
  if (counts.introduced > 0) readiness = 'not-ready';
  else if (counts.inheritedFailures > 0 || counts.noRuns > 0) readiness = 'check';
  return { counts, readiness };
}
