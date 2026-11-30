import Resolver from '@forge/resolver';
import { getOverview } from '../queries';

const resolver = new Resolver();

// Called by the issue panel. Project and issue come from Forge's trusted context, not from
// the browser, so a user cannot ask for another project's data by editing the request.
resolver.define('getOverview', async ({ context }) => {
  const extension = (context && context.extension) || {};
  return getOverview({
    projectKey: extension.project && extension.project.key,
    issueKey: extension.issue && extension.issue.key,
  });
});

export const handler = resolver.getDefinitions();
