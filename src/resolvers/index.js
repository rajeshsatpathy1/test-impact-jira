import Resolver from '@forge/resolver';
import { getOverview } from '../queries';
import { getFailureOwner, recordFailureOwner } from '../ownership';

const resolver = new Resolver();

/**
 * Project and issue always come from Forge's trusted context, not from the browser, so a user
 * cannot ask for another project's data by editing the request.
 */
function trusted(context) {
  const extension = (context && context.extension) || {};
  return {
    projectKey: extension.project && extension.project.key,
    issueKey: extension.issue && extension.issue.key,
  };
}

// Called by the issue panel when it loads.
resolver.define('getOverview', async ({ context }) => getOverview(trusted(context)));

// "Create bug" (piece F): where a failing test's failure came from, and a Bug draft.
resolver.define('getFailureOwner', async ({ payload, context }) =>
  getFailureOwner({ ...trusted(context), testId: payload && payload.testId }));

// After the Bug is created or chosen: remember it owns the test (checked as the current user).
resolver.define('recordFailureOwner', async ({ payload, context }) =>
  recordFailureOwner({
    ...trusted(context),
    testId: payload && payload.testId,
    ownerIssue: payload && payload.ownerIssue,
  }));

export const handler = resolver.getDefinitions();
