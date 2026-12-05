import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box, DynamicTable, Em, EmptyState, Heading, Inline, Link, Lozenge, SectionMessage, Spinner, Stack, Text,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const VERDICT_APPEARANCE = { failing: 'removed', flaky: 'inprogress', stable: 'success' };

const testHead = {
  cells: [
    { key: 'verdict', content: 'Verdict', width: 12 },
    { key: 'title', content: 'Test', isSortable: true },
    { key: 'score', content: 'Flake score', isSortable: true, width: 14 },
    { key: 'runs', content: 'Runs', isSortable: true, width: 8 },
  ],
};

const runHead = {
  cells: [
    { key: 'when', content: 'Started' },
    { key: 'branch', content: 'Branch' },
    { key: 'result', content: 'Result' },
  ],
};

const testRows = (tests) =>
  tests.map((t) => ({
    key: t.testId,
    cells: [
      { key: 'verdict', content: <Lozenge appearance={VERDICT_APPEARANCE[t.verdict]}>{t.verdict}</Lozenge> },
      { key: 'title', content: t.title },
      { key: 'score', content: `${Math.round(t.flakeScore * 100)}%` },
      { key: 'runs', content: String(t.runs) },
    ],
  }));

// Labels and colours for the issue-vs-baseline verdicts (see src/diff.js for the rules).
const IMPACT_LABEL = {
  regression: 'regression',
  'newly-flaky': 'newly flaky',
  'new-failing': 'new, failing',
  'new-flaky': 'new, flaky',
  fixed: 'fixed',
};
const IMPACT_APPEARANCE = {
  regression: 'removed',
  'newly-flaky': 'moved',
  'new-failing': 'removed',
  'new-flaky': 'moved',
  fixed: 'success',
};

const impactHead = {
  cells: [
    { key: 'verdict', content: 'Verdict', width: 16 },
    { key: 'title', content: 'Test' },
    { key: 'change', content: 'Baseline → this issue', width: 22 },
    { key: 'evidence', content: 'Attempts', width: 12 },
  ],
};

const impactRows = (tests) =>
  tests.map((t) => ({
    key: t.testId,
    cells: [
      { key: 'verdict', content: <Lozenge appearance={IMPACT_APPEARANCE[t.verdict]}>{IMPACT_LABEL[t.verdict]}</Lozenge> },
      { key: 'title', content: t.title },
      { key: 'change', content: `${t.baseline || 'not run'} → ${t.candidate}` },
      // Fewer than 3 attempts on the change: the verdict is a hint, not a conclusion.
      { key: 'evidence', content: t.lowEvidence ? `${t.candidateAttempts} (low evidence)` : String(t.candidateAttempts) },
    ],
  }));

/** Short commit id for display. */
const shortSha = (sha) => (sha ? String(sha).slice(0, 7) : '');

/** Repo names as shown to people: runs posted without a repo belong to "default". */
const repoLabel = (repo) => (repo === 'default' ? 'this repository' : repo);

/** "the main branch", "the release/2.3 branch", or "the default branch" when CI did not say. */
const targetLabel = (target) => (target ? `the ${target} branch` : 'the default branch');

/**
 * One sentence saying what this group's runs were compared with, so people can trust (or
 * question) the verdicts. See chooseBaseline in src/diff.js for the matching rules.
 */
const baselineSentence = (g, issueKey) => {
  const runs = `${g.candidateRuns} run(s) of ${g.pr ? `PR #${g.pr}` : issueKey}`;
  const branch = targetLabel(g.target);
  if (g.baselineMatch === 'base') {
    return `${runs} on base ${shortSha(g.base)} compared with ${g.baselineRuns} run(s) of ${branch} at that commit.`;
  }
  if (g.baselineMatch === 'none') return `${runs}; no runs of ${branch} to compare with yet.`;
  return `${runs} compared with ${g.baselineRuns} run(s) of ${branch} from before this issue started.`;
};

/**
 * Heading for one group: the repo, and for pull request runs a link to the PR and its target,
 * e.g. "rajeshsatpathy1/eshop · PR #42 → main".
 */
const GroupHeading = ({ g, introduced, fixed }) => (
  <Inline space="space.100" alignBlock="center">
    <Heading size="xxsmall">{repoLabel(g.repo)}</Heading>
    {g.pr && (g.prUrl ? <Link href={g.prUrl} openNewTab>{`PR #${g.pr}`}</Link> : <Text>{`PR #${g.pr}`}</Text>)}
    {g.pr && g.target && <Text>{`→ ${g.target}`}</Text>}
    {g.prState === 'merged' && <Lozenge appearance="new">merged</Lozenge>}
    <Lozenge appearance={introduced > 0 ? 'removed' : 'success'}>
      {introduced > 0 ? `${introduced} introduced` : 'nothing introduced'}
    </Lozenge>
    {fixed > 0 && <Lozenge appearance="success">{`${fixed} fixed`}</Lozenge>}
  </Inline>
);

/** The comparison for one repo and pull request: verdict counts, caveats and the changed tests. */
const GroupImpact = ({ g, issueKey, showHeading }) => {
  const introduced = g.tests.filter((t) => t.introduced);
  const fixed = g.tests.filter((t) => t.verdict === 'fixed');
  const unchanged = g.totals.unchanged + g.totals['new-stable'];
  const branch = targetLabel(g.target);
  return (
    <Stack space="space.100">
      {showHeading && <GroupHeading g={g} introduced={introduced.length} fixed={fixed.length} />}
      {g.pr && g.prTitle && <Text><Em>{g.prTitle}</Em></Text>}
      {g.prState === 'merged' && (
        <Text>
          {`Landed in ${branch}${g.mergeCommit ? ` as ${shortSha(g.mergeCommit)}` : ''}. `
            + (g.landedTested ? 'It has been tested there since.' : 'It has not been tested there yet.')}
        </Text>
      )}
      <Text>{`${baselineSentence(g, issueKey)} ${unchanged} test(s) unchanged.`}</Text>
      {g.olderRuns > 0 && (
        <Text>{`${g.olderRuns} older run(s) on a previous base are not counted: the code has since been updated from ${branch}.`}</Text>
      )}
      {g.baselineMatch === 'none' && (
        <SectionMessage appearance="warning" title="No baseline yet">
          <Text>{`Run the tests on ${branch} so these results have something to compare against. Until then every test counts as new.`}</Text>
        </SectionMessage>
      )}
      {g.base && g.baselineMatch === 'time' && (
        <SectionMessage appearance="information" title="Base commit was never tested">
          <Text>{`No run of ${branch} exists for base ${shortSha(g.base)}, so runs from before this issue started are used. Changes merged into ${branch} since then may show up here.`}</Text>
        </SectionMessage>
      )}
      {g.baselineFallback && (
        <SectionMessage appearance="information" title="Baseline is newer than this issue">
          <Text>{`No runs of ${branch} exist from before this issue started, so the newest ones are used instead.`}</Text>
        </SectionMessage>
      )}
      {introduced.length + fixed.length > 0 && (
        <DynamicTable head={impactHead} rows={impactRows([...introduced, ...fixed])} label={`Tests changed in ${g.repo}${g.pr ? ` PR ${g.pr}` : ''}`} />
      )}
    </Stack>
  );
};

/**
 * Pull requests closed without merging: their runs are not counted (the approach was dropped),
 * but they are listed so nobody wonders where the results went.
 */
const ClosedPrs = ({ closed }) => (
  <Stack space="space.050">
    <Heading size="xxsmall">Closed without merging (not counted)</Heading>
    {closed.map((c) => (
      // Link and count on one line, the title below: keeps the row readable in a narrow panel.
      <Stack key={`${c.repo}|${c.pr}`} space="space.025">
        <Inline space="space.100" alignBlock="center">
          {c.prUrl ? <Link href={c.prUrl} openNewTab>{`PR #${c.pr}`}</Link> : <Text>{`PR #${c.pr}`}</Text>}
          {c.introducedCount > 0 && <Lozenge>{`had ${c.introducedCount} introduced`}</Lozenge>}
        </Inline>
        <Text>{`${repoLabel(c.repo)}${c.prTitle ? `: ${c.prTitle}` : ''}`}</Text>
      </Stack>
    ))}
  </Stack>
);

/**
 * "Introduced by this issue": what this issue's runs changed compared with their target branch.
 * A story can have pull requests (or pushed branches) in several repos; each group is compared
 * with its own target branch in its own repo.
 */
const ImpactSection = ({ impact, issueKey }) => {
  const several = impact.groups.length > 1;
  return (
    <Stack space="space.150">
      <Inline space="space.100" alignBlock="center">
        <Heading size="xsmall">Introduced by this issue</Heading>
        <Lozenge appearance={impact.introducedCount > 0 ? 'removed' : 'success'} isBold>
          {impact.introducedCount > 0 ? `${impact.introducedCount} introduced` : 'nothing introduced'}
        </Lozenge>
        {impact.prCount > 0 && <Lozenge>{`${impact.prCount} pull request(s)`}</Lozenge>}
        {impact.repoCount > 1 && <Lozenge>{`${impact.repoCount} repos`}</Lozenge>}
      </Inline>
      {impact.introducedCount > 0 && (
        <SectionMessage appearance="warning" title="Fix these within this issue">
          <Text>These tests got worse in this issue's changes. Fix the code or the test before closing the issue.</Text>
        </SectionMessage>
      )}
      {impact.groups.length === 0 && <Text>No open or merged pull requests for this issue.</Text>}
      {impact.groups.map((g) => (
        <GroupImpact
          key={`${g.repo}|${g.pr || ''}`}
          g={g}
          issueKey={issueKey}
          showHeading={several || g.repo !== 'default' || Boolean(g.pr)}
        />
      ))}
      {impact.closed.length > 0 && <ClosedPrs closed={impact.closed} />}
    </Stack>
  );
};

/**
 * What a run is and what it is attributed to, e.g.
 * "me/eshop: PR #42 ESHOP-1-x → main (ESHOP-1)", "me/eshop: main (baseline)".
 */
const runLabel = (r) => {
  const repo = r.repo !== 'default' ? `${r.repo}: ` : '';
  const what = r.pr ? `PR #${r.pr} ${r.branch || ''}${r.target ? ` → ${r.target}` : ''}` : r.branch || '-';
  let attributed = '';
  if (r.issueKeys.length > 0) attributed = ` (${r.issueKeys.join(', ')})`;
  else if (r.baseline) attributed = ' (baseline)';
  return `${repo}${what}${attributed}`;
};

const runRows = (runs) =>
  runs.map((r) => ({
    key: r.runId,
    cells: [
      { key: 'when', content: r.startedAt ? new Date(r.startedAt).toLocaleString() : 'unknown' },
      {
        key: 'branch',
        // Show what the run is attributed to: an issue, a baseline (default branch) run, or just the branch.
        content: runLabel(r),
      },
      { key: 'result', content: `${r.counts.passed} passed, ${r.counts.failed} failed, ${r.counts.flaky} flaky` },
    ],
  }));

const App = () => {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    invoke('getOverview').then(setData).catch((e) => setError(String(e)));
  }, []);

  if (error) {
    return <SectionMessage appearance="error" title="Could not load test results">{error}</SectionMessage>;
  }
  if (!data) return <Spinner label="Loading test results" />;

  if (data.runs.length === 0) {
    const example = data.issueKey ? `${data.issueKey}-short-name` : `${data.projectKey}-123-short-name`;
    return (
      <Stack space="space.100">
        <EmptyState
          header="Nothing linked to this issue yet"
          description={`No test runs have been reported for project ${data.projectKey}, so there is nothing to compare.`}
        />
        <Text>{`To connect a repository: add the Test Impact workflow with PROJECT_KEY set to ${data.projectKey}, add the TEST_IMPACT_URL and INGEST_TOKEN secrets, and push a branch named like ${example}.`}</Text>
      </Stack>
    );
  }

  const latest = data.runs[0];
  const flakyCount = data.tests.filter((t) => t.verdict === 'flaky').length;
  const failingCount = data.tests.filter((t) => t.verdict === 'failing').length;

  return (
    <Stack space="space.200">
      <Inline space="space.100" alignBlock="center">
        <Heading size="small">{`Project ${data.projectKey}`}</Heading>
        <Lozenge appearance="removed" isBold>{`${failingCount} failing`}</Lozenge>
        <Lozenge appearance="inprogress" isBold>{`${flakyCount} flaky`}</Lozenge>
        <Lozenge appearance="success">{`${data.tests.length} tests`}</Lozenge>
      </Inline>
      <Text>{`Latest run: ${latest.counts.passed} passed, ${latest.counts.failed} failed, ${latest.counts.flaky} flaky.`}</Text>

      {data.impact ? (
        <ImpactSection impact={data.impact} issueKey={data.issueKey} />
      ) : (
        <Text>{`Nothing linked to this issue yet. Push a branch named after it (for example ${data.issueKey}-short-name) to compare it with the baseline.`}</Text>
      )}

      {data.linked.length > 0 && (
        <Box>
          <Heading size="xsmall">Tests linked to this issue</Heading>
          <DynamicTable head={testHead} rows={testRows(data.linked)} label="Tests linked to this issue" />
        </Box>
      )}

      <Box>
        <Heading size="xsmall">Needs attention</Heading>
        <DynamicTable
          head={testHead}
          rows={testRows(data.tests.filter((t) => t.verdict !== 'stable'))}
          rowsPerPage={8}
          emptyView={<Text>No flaky or failing tests.</Text>}
          label="Flaky and failing tests"
        />
      </Box>

      <Box>
        <Heading size="xsmall">Recent runs</Heading>
        <DynamicTable head={runHead} rows={runRows(data.runs)} label="Recent runs" />
      </Box>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
