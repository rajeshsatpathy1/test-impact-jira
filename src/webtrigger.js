// Web trigger entry point: CI posts a test report here.
//
// Forge does not authenticate web trigger URLs, so we check a shared token ourselves.
//
// This trigger is declared with `response.type: static` in manifest.yml. A static web trigger
// can only answer with one of the fixed responses listed under `outputs` in the manifest; the
// function picks one by returning `{ outputKey }`. That means no app data can leave Jira through
// this URL, which is what makes the app eligible for the "Runs on Atlassian" program. The cost:
// CI only gets a status (created, duplicate, unauthorized, ...), not details such as the run id.
// Details are written to the app logs instead (`forge logs`).
import { isAuthorized, ingestPlaywright, resetProject, recordPrEvent } from './ingest';

export const handler = async (request) => {
  if (request.method !== 'POST') {
    return { outputKey: 'method-not-allowed' };
  }

  // INGEST_TOKEN is an encrypted Forge environment variable set by the app admin.
  if (!isAuthorized(request.headers, process.env.INGEST_TOKEN)) {
    return { outputKey: 'unauthorized' };
  }

  try {
    // userPath selects the operation, e.g. POST <webtrigger-url>/playwright?project=ESHOP
    if (request.userPath === '/playwright') {
      const result = await ingestPlaywright(request);
      console.log('Ingest result', JSON.stringify(result));
      return { outputKey: result.outcome };
    }
    if (request.userPath === '/pr-event') {
      const result = await recordPrEvent(request);
      console.log('PR event result', JSON.stringify(result));
      return { outputKey: result.outcome };
    }
    if (request.userPath === '/reset') {
      const result = await resetProject(request);
      console.log('Reset result', JSON.stringify(result));
      return { outputKey: result.outcome };
    }
    return { outputKey: 'not-found' };
  } catch (e) {
    console.error('Web trigger failed', e);
    return { outputKey: 'error' };
  }
};
