// Parser for Playwright's JSON reporter output (reporter: [['json', { outputFile }]]).
// Pure functions only: no Forge or storage calls, so it can be unit tested with plain Node.
import { createHash } from 'node:crypto';

// Playwright's per-test `status` field is the authoritative outcome:
//   expected -> passed, unexpected -> failed, flaky -> passed only after a retry, skipped.
const STATUS_MAP = {
  expected: 'passed',
  unexpected: 'failed',
  flaky: 'flaky',
  skipped: 'skipped',
};

const MAX_MESSAGE_LENGTH = 500;

/** Short, stable hash helper. */
function shortHash(text, length = 12) {
  return createHash('sha256').update(text).digest('hex').slice(0, length);
}

/** Remove ANSI colour codes that Playwright adds to error text. */
function stripAnsi(text) {
  // eslint-disable-next-line no-control-regex
  return text.replace(/\u001b\[[0-9;]*m/g, '');
}

/**
 * Turn an error message into a signature that stays the same across runs.
 * Numbers, hex ids, timestamps and quoted values are masked so that
 * "Timeout 800ms exceeded" and "Timeout 1200ms exceeded" cluster together.
 */
export function normalizeErrorMessage(message) {
  const lines = stripAnsi(String(message || ''))
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !/^call log:?$/i.test(line) && !/^-\s*(waiting|navigat)/i.test(line));

  return lines
    .slice(0, 3)
    .join(' | ')
    .replace(/https?:\/\/[^\s)]+/g, '<url>')
    .replace(/[A-Za-z]:\\[^\s)]+|\/[\w.-]+(\/[\w.-]+)+/g, '<path>')
    .replace(/0x[0-9a-f]+/gi, '<hex>')
    .replace(/\b[0-9a-f]{8,}\b/gi, '<id>')
    .replace(/\d+(\.\d+)?/g, 'N')
    .replace(/"[^"]*"|'[^']*'/g, '<str>')
    .slice(0, 500);
}

/**
 * The error as people read it: colour codes and Playwright's "Call log" lines removed, first
 * four lines kept. Unlike normalizeErrorMessage, numbers and names stay as they were, so a Bug
 * description shows "Timed out 2000ms waiting for ..." rather than "Timed out Nms ...".
 */
export function readableErrorMessage(message) {
  const lines = stripAnsi(String(message || ''))
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line) => line.trim() && !/^\s*call log:?$/i.test(line) && !/^\s*-\s*(waiting|navigat)/i.test(line));
  return lines.slice(0, 4).join('\n').slice(0, MAX_MESSAGE_LENGTH);
}

/** Signature = hash of the normalized message plus the source file the error points at. */
export function errorSignature(error) {
  if (!error) return null;
  const normalized = normalizeErrorMessage(error.message || error.value || '');
  const file = error.location && error.location.file
    ? String(error.location.file).split(/[\\/]/).pop()
    : '';
  return shortHash(`${normalized}@${file}`);
}

function firstError(results) {
  // Use the last attempt that has an error: it is the one that decided the outcome.
  for (let i = results.length - 1; i >= 0; i -= 1) {
    const errors = results[i].errors || [];
    if (errors.length > 0) return errors[0];
    if (results[i].error) return results[i].error;
  }
  return null;
}

/** Walk the nested `suites` tree and call `visit(spec, suiteTitles)` for every spec. */
function walkSuites(suites, visit, titles = []) {
  for (const suite of suites || []) {
    const path = suite.title ? [...titles, suite.title] : titles;
    for (const spec of suite.specs || []) visit(spec, path);
    walkSuites(suite.suites, visit, path);
  }
}

/**
 * Parse a Playwright JSON report into Test Impact's normalized shape.
 * Throws an Error with a user-readable message when the input is not a Playwright report.
 */
export function parsePlaywrightReport(report) {
  if (!report || typeof report !== 'object' || !Array.isArray(report.suites) || !report.stats) {
    throw new Error('Not a Playwright JSON report: expected top-level "suites" and "stats".');
  }

  const executions = [];
  walkSuites(report.suites, (spec, titles) => {
    for (const test of spec.tests || []) {
      const status = STATUS_MAP[test.status];
      if (!status) continue; // unknown status values are ignored, not guessed at
      const results = test.results || [];
      const error = status === 'passed' || status === 'skipped' ? null : firstError(results);
      const file = spec.file || titles[0] || 'unknown';
      const project = test.projectName || test.projectId || 'default';
      const fullTitle = [...titles.slice(1), spec.title].join(' > ');

      executions.push({
        // Stable across runs so history can be tracked: file + title + Playwright project.
        testId: shortHash(`${file}::${fullTitle}::${project}`),
        title: fullTitle,
        file,
        project,
        status,
        attempts: results.length,
        retries: Math.max(0, results.length - 1),
        durationMs: Math.round(results.reduce((sum, r) => sum + (r.duration || 0), 0)),
        errorSignature: errorSignature(error),
        errorMessage: error ? readableErrorMessage(error.message || error.value) : null,
      });
    }
  });

  // Playwright's `repeatEach` option (and some sharding setups) report the same test several
  // times in one run. For history we want ONE result per test per run, otherwise six copies of
  // a test would count as six runs and inflate its flake score.
  // Rule for the combined outcome:
  //   - every copy failed                         -> failed (a real, consistent failure)
  //   - a mix of failures and passes/retries      -> flaky  (same code, different results)
  //   - otherwise the most severe copy wins.
  // We keep the details (error, retries) of the most severe copy so the failure stays explainable.
  const severity = { skipped: 0, passed: 1, flaky: 2, failed: 3 };
  const groups = new Map();
  for (const e of executions) {
    const group = groups.get(e.testId) || { worst: e, statuses: new Set(), repeats: 0 };
    if (severity[e.status] > severity[group.worst.status]) group.worst = e;
    group.statuses.add(e.status);
    group.repeats += 1;
    groups.set(e.testId, group);
  }
  const uniqueExecutions = [...groups.values()].map(({ worst, statuses, repeats }) => {
    const mixed = statuses.has('failed') && (statuses.has('passed') || statuses.has('flaky'));
    return { ...worst, status: mixed ? 'flaky' : worst.status, repeats };
  });

  const counts = { passed: 0, failed: 0, flaky: 0, skipped: 0 };
  for (const e of uniqueExecutions) counts[e.status] += 1;

  return {
    source: 'playwright',
    startedAt: (report.stats && report.stats.startTime) || null,
    durationMs: Math.round((report.stats && report.stats.duration) || 0),
    counts,
    executions: uniqueExecutions,
  };
}
