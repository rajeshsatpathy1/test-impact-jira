import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanReleaseName, jqlString, releaseSearches, issueReleaseStatus, releaseSummary } from '../src/release.js';

test('cleanReleaseName trims and rejects empty, huge or control-character names', () => {
  assert.equal(cleanReleaseName('  Spring sale '), 'Spring sale');
  assert.equal(cleanReleaseName(''), null);
  assert.equal(cleanReleaseName(undefined), null);
  assert.equal(cleanReleaseName('x'.repeat(256)), null);
  assert.equal(cleanReleaseName('a\nb'), null);
});

test('jqlString escapes quotes and backslashes so names cannot break out of the literal', () => {
  assert.equal(jqlString('Spring sale'), '"Spring sale"');
  assert.equal(jqlString('v2 "beta"'), '"v2 \\"beta\\""');
  assert.equal(jqlString('a\\" OR project = X'), '"a\\\\\\" OR project = X"');
});

test('releaseSearches tries the fix version, then the label only for names without spaces', () => {
  const both = releaseSearches('ESHOP', 'spring-sale');
  assert.deepEqual(both.map((s) => s.matchedBy), ['fixVersion', 'label']);
  assert.equal(both[0].jql, 'project = "ESHOP" AND fixVersion = "spring-sale" ORDER BY key ASC');
  assert.equal(both[1].jql, 'project = "ESHOP" AND labels = "spring-sale" ORDER BY key ASC');
  assert.deepEqual(releaseSearches('ESHOP', 'Spring sale').map((s) => s.matchedBy), ['fixVersion']);
});

const issue = { key: 'ESHOP-1', summary: 'Catalog', status: 'In Progress' };
const t = (testId, verdict, baseline, candidate, introduced) =>
  ({ testId, title: `T ${testId}`, verdict, baseline, candidate, introduced, lowEvidence: false });

test('issueReleaseStatus: no comparison means no runs', () => {
  const row = issueReleaseStatus(issue, null);
  assert.equal(row.verdict, 'no-runs');
  assert.equal(row.key, 'ESHOP-1');
  assert.equal(row.unownedFailures, 0);
});

test('issueReleaseStatus: an introduced test wins over inherited ones and owners are counted', () => {
  const impact = {
    groups: [
      { repo: 'o/r', pr: 1, prState: 'open', prUrl: 'u1', tests: [t('a', 'new-flaky', null, 'flaky', true), t('b', 'unchanged', 'stable', 'stable', false)] },
      { repo: 'o/r', pr: 2, prState: 'merged', prUrl: 'u2', tests: [t('c', 'unchanged', 'failing', 'failing', false)] },
    ],
  };
  const row = issueReleaseStatus(issue, impact, new Map([['c', 'ESHOP-2']]));
  assert.equal(row.verdict, 'introduced');
  assert.deepEqual(row.introduced.map((x) => x.title), ['T a']);
  assert.deepEqual(row.inherited.map((x) => x.title), ['T c']);
  assert.equal(row.unownedFailures, 1); // a has no owner, c is owned by ESHOP-2
  assert.deepEqual(row.pullRequests.map((p) => [p.pr, p.state]), [[1, 'open'], [2, 'merged']]);
});

test('issueReleaseStatus: only failures already on the target branch = inherited; all green = clean', () => {
  const inherited = issueReleaseStatus(issue, { groups: [{ repo: 'o/r', pr: null, tests: [t('c', 'unchanged', 'failing', 'failing', false)] }] });
  assert.equal(inherited.verdict, 'inherited-failures');
  assert.deepEqual(inherited.pullRequests, []);
  const clean = issueReleaseStatus(issue, { groups: [{ repo: 'o/r', pr: 3, tests: [t('b', 'unchanged', 'stable', 'stable', false), t('d', 'fixed', 'failing', 'stable', false)] }] });
  assert.equal(clean.verdict, 'clean');
});

test('releaseSummary: any introduced = not ready; inherited or untested = check; else ready', () => {
  const rows = (...verdicts) => verdicts.map((verdict) => ({ verdict }));
  assert.equal(releaseSummary(rows('clean', 'introduced', 'no-runs')).readiness, 'not-ready');
  assert.equal(releaseSummary(rows('clean', 'inherited-failures')).readiness, 'check');
  assert.equal(releaseSummary(rows('clean', 'no-runs')).readiness, 'check');
  assert.equal(releaseSummary(rows('clean', 'clean')).readiness, 'ready');
  assert.deepEqual(releaseSummary(rows('clean', 'introduced')).counts, { issues: 2, introduced: 1, inheritedFailures: 0, clean: 1, noRuns: 0 });
});
