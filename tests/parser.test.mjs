import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readableErrorMessage, normalizeErrorMessage } from '../src/parsers/playwright.js';

const raw = '\u001b[31mTimed out 2000ms waiting for \u001b[39mexpect(locator).toBeVisible()\n\nLocator: getByRole(\'heading\', { name: \'Winter sale\' })\nExpected: visible\nCall log:\n  - waiting for getByRole(\'heading\')\n';

test('readableErrorMessage keeps numbers and names, drops colour codes and the call log', () => {
  assert.equal(
    readableErrorMessage(raw),
    "Timed out 2000ms waiting for expect(locator).toBeVisible()\nLocator: getByRole('heading', { name: 'Winter sale' })\nExpected: visible",
  );
});

test('normalizeErrorMessage still blurs details so similar errors group together', () => {
  assert.match(normalizeErrorMessage(raw), /^Timed out Nms waiting/);
});

test('readableErrorMessage handles missing input', () => {
  assert.equal(readableErrorMessage(undefined), '');
});
