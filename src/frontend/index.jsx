import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box, DynamicTable, EmptyState, Heading, Inline, Lozenge, SectionMessage, Spinner, Stack, Text,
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

/**
 * One sentence saying what this repo's runs were compared with, so people can trust (or
 * question) the verdicts. See chooseBaseline in src/diff.js for the matching rules.
 */
const baselineSentence = (r, issueKey) => {
  const runs = `${r.candidateRuns} run(s) of ${issueKey}`;
  if (r.baselineMatch === 'base') {
    return `${runs} on base ${shortSha(r.base)} compared with ${r.baselineRuns} default-branch run(s) up to that commit.`;
  }
  if (r.baselineMatch === 'none') return `${runs}; no default-branch runs to compare with yet.`;
  return `${runs} compared with ${r.baselineRuns} default-branch run(s) from before this issue started.`;
};

/** The comparison for one repo: verdict counts, caveats and the changed tests. */
const RepoImpact = ({ r, issueKey, showRepo }) => {
  const introduced = r.tests.filter((t) => t.introduced);
  const fixed = r.tests.filter((t) => t.verdict === 'fixed');
  const unchanged = r.totals.unchanged + r.totals['new-stable'];
  return (
    <Stack space="space.100">
      {showRepo && (
        <Inline space="space.100" alignBlock="center">
          <Heading size="xxsmall">{repoLabel(r.repo)}</Heading>
          <Lozenge appearance={introduced.length > 0 ? 'removed' : 'success'}>
            {introduced.length > 0 ? `${introduced.length} introduced` : 'nothing introduced'}
          </Lozenge>
          {fixed.length > 0 && <Lozenge appearance="success">{`${fixed.length} fixed`}</Lozenge>}
        </Inline>
      )}
      <Text>{`${baselineSentence(r, issueKey)} ${unchanged} test(s) unchanged.`}</Text>
      {r.olderRuns > 0 && (
        <Text>{`${r.olderRuns} older run(s) on a previous base are not counted: the branch has since been updated from the default branch.`}</Text>
      )}
      {r.baselineMatch === 'none' && (
        <SectionMessage appearance="warning" title="No baseline yet">
          <Text>Run the tests on the default branch so this issue's results have something to compare against. Until then every test counts as new.</Text>
        </SectionMessage>
      )}
      {r.base && r.baselineMatch === 'time' && (
        <SectionMessage appearance="information" title="Base commit was never tested">
          <Text>{`No default-branch run exists for base ${shortSha(r.base)}, so runs from before this issue started are used. Changes merged into the default branch since then may show up here.`}</Text>
        </SectionMessage>
      )}
      {r.baselineFallback && (
        <SectionMessage appearance="information" title="Baseline is newer than this issue">
          <Text>No default-branch runs exist from before this issue started, so the newest baseline runs are used instead.</Text>
        </SectionMessage>
      )}
      {introduced.length + fixed.length > 0 && (
        <DynamicTable head={impactHead} rows={impactRows([...introduced, ...fixed])} label={`Tests changed by this issue in ${r.repo}`} />
      )}
    </Stack>
  );
};

/**
 * "Introduced by this issue": what this issue's runs changed compared with the default branch.
 * One story can have branches in several repos; each repo is compared with its own default branch.
 */
const ImpactSection = ({ impact, issueKey }) => {
  const multiRepo = impact.repos.length > 1;
  return (
    <Stack space="space.150">
      <Inline space="space.100" alignBlock="center">
        <Heading size="xsmall">Introduced by this issue</Heading>
        <Lozenge appearance={impact.introducedCount > 0 ? 'removed' : 'success'} isBold>
          {impact.introducedCount > 0 ? `${impact.introducedCount} introduced` : 'nothing introduced'}
        </Lozenge>
        {multiRepo && <Lozenge>{`${impact.repos.length} repos`}</Lozenge>}
      </Inline>
      {impact.introducedCount > 0 && (
        <SectionMessage appearance="warning" title="Fix these within this issue">
          <Text>These tests got worse on this issue's branch. Fix the code or the test before closing the issue.</Text>
        </SectionMessage>
      )}
      {impact.repos.map((r) => (
        <RepoImpact key={r.repo} r={r} issueKey={issueKey} showRepo={multiRepo || r.repo !== 'default'} />
      ))}
    </Stack>
  );
};

const runRows = (runs) =>
  runs.map((r) => ({
    key: r.runId,
    cells: [
      { key: 'when', content: r.startedAt ? new Date(r.startedAt).toLocaleString() : 'unknown' },
      {
        key: 'branch',
        // Show what the run is attributed to: an issue, a baseline (default branch) run, or just the branch.
        content: `${r.repo !== 'default' ? `${r.repo}: ` : ''}${r.branch || '-'}${r.issueKey ? ` (${r.issueKey})` : r.baseline ? ' (baseline)' : ''}`,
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
