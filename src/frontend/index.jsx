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

const runRows = (runs) =>
  runs.map((r) => ({
    key: r.runId,
    cells: [
      { key: 'when', content: r.startedAt ? new Date(r.startedAt).toLocaleString() : 'unknown' },
      {
        key: 'branch',
        // Show what the run is attributed to: an issue, a baseline (default branch) run, or just the branch.
        content: r.issueKey ? `${r.branch || '-'} (${r.issueKey})` : `${r.branch || '-'}${r.baseline ? ' (baseline)' : ''}`,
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
    return (
      <EmptyState
        header="No test runs yet"
        description="Post a Playwright JSON report to this app's web trigger and results will appear here."
      />
    );
  }

  const latest = data.runs[0];
  const flakyCount = data.tests.filter((t) => t.verdict === 'flaky').length;
  const failingCount = data.tests.filter((t) => t.verdict === 'failing').length;

  return (
    <Stack space="space.200">
      {data.usingFallback && (
        <SectionMessage appearance="information" title="Showing another project's results">
          {`No runs for ${data.requestedProjectKey}. Showing project ${data.projectKey} instead (demo data).`}
        </SectionMessage>
      )}

      <Inline space="space.100" alignBlock="center">
        <Heading size="small">{`Project ${data.projectKey}`}</Heading>
        <Lozenge appearance="removed" isBold>{`${failingCount} failing`}</Lozenge>
        <Lozenge appearance="inprogress" isBold>{`${flakyCount} flaky`}</Lozenge>
        <Lozenge appearance="success">{`${data.tests.length} tests`}</Lozenge>
      </Inline>
      <Text>{`Latest run: ${latest.counts.passed} passed, ${latest.counts.failed} failed, ${latest.counts.flaky} flaky.`}</Text>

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
