// Web trigger entry point: CI posts a test report here.
//
// Forge does not authenticate web trigger URLs, so we check a token ourselves: the site's own
// token, made by a Jira admin on the app's admin page (see src/setup.js).
//
// This trigger is declared with `response.type: static` in manifest.yml. A static web trigger
// can only answer with one of the fixed responses listed under `outputs` in the manifest; the
// function picks one by returning `{ outputKey }`. That means no app data can leave Jira through
// this URL, which is what makes the app eligible for the "Runs on Atlassian" program. The cost:
// CI only gets a status (created, duplicate, unauthorized, ...), not details such as the run id.
// A short summary goes to the app logs (`forge logs`): outcome, ids and counts only, never repo
// names, issue keys or test titles, which are the customer's data.
import { isAuthorized, ingestPlaywright, resetProject, recordPrEvent } from './ingest';
import { siteTokenHash, tokenMatchesHash } from './setup';
import { logSummary } from './logging';

/**
 * The site's own token when an admin has made one. Until then, the developer's INGEST_TOKEN
 * environment variable (development only; leave it unset in production, so a Marketplace
 * install accepts nothing until its admin makes a token).
 */
async function authorized(headers) {
  const hash = await siteTokenHash();
  if (hash) return tokenMatchesHash(headers, hash);
  return isAuthorized(headers, process.env.INGEST_TOKEN);
}

export const handler = async (request) => {
  if (request.method !== 'POST') {
    return { outputKey: 'method-not-allowed' };
  }

  try {
    if (!(await authorized(request.headers))) {
      return { outputKey: 'unauthorized' };
    }

    // userPath selects the operation, e.g. POST <webtrigger-url>/playwright?project=ESHOP
    if (request.userPath === '/playwright') {
      const result = await ingestPlaywright(request);
      console.log('Ingest result', logSummary(result));
      return { outputKey: result.outcome };
    }
    if (request.userPath === '/pr-event') {
      const result = await recordPrEvent(request);
      console.log('PR event result', logSummary(result));
      return { outputKey: result.outcome };
    }
    if (request.userPath === '/reset') {
      const result = await resetProject(request);
      console.log('Reset result', logSummary(result));
      return { outputKey: result.outcome };
    }
    return { outputKey: 'not-found' };
  } catch (e) {
    console.error('Web trigger failed', e && e.message);
    return { outputKey: 'error' };
  }
};
