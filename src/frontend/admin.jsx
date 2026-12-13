// Admin setup page (Jira settings > Apps > Test Impact, and Configure in Manage apps).
// Shows this site's upload URL and makes its ingest token: what a CI pipeline needs to send
// test reports. The token is shown once; only its hash is stored.
import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Button, CodeBlock, Heading, Inline, Lozenge, SectionMessage, Spinner, Stack, Text,
} from '@forge/react';
import { invoke } from '@forge/bridge';

// The smallest CI step that uploads a Playwright JSON report. The full GitHub workflow (PR
// verdicts, merge gate, PR lifecycle) is in the app's documentation.
// Branch, commit and repo go through env (never pasted into the script, so a branch name
// can't inject shell commands) and are URL-encoded with jq, which GitHub runners include.
const uploadStep = (projectKey) => `- name: Post report to Test Impact
  if: always()
  env:
    TEST_IMPACT_URL: \${{ secrets.TEST_IMPACT_URL }}
    TEST_IMPACT_TOKEN: \${{ secrets.INGEST_TOKEN }}
    BRANCH: \${{ github.head_ref || github.ref_name }}
    COMMIT: \${{ github.sha }}
    REPO: \${{ github.repository }}
  run: |
    enc() { jq -rn --arg v "$1" '$v|@uri'; }
    curl --fail-with-body -X POST \\
      "$TEST_IMPACT_URL/playwright?project=${projectKey}&branch=$(enc "$BRANCH")&commit=$COMMIT&repo=$(enc "$REPO")" \\
      -H "Content-Type: application/json" \\
      -H "X-Test-Impact-Token: $TEST_IMPACT_TOKEN" \\
      --data-binary @playwright-report/results.json`;

const App = () => {
  const [setup, setSetup] = useState(null);
  const [error, setError] = useState(null);
  const [fresh, setFresh] = useState(null); // { token, createdAt } just made; shown once
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const load = () =>
    invoke('getSetup')
      .then((result) => (result && result.error ? setError(result.error) : setSetup(result)))
      .catch((e) => setError(String(e)));
  useEffect(() => {
    load();
  }, []);

  const makeToken = async () => {
    setBusy(true);
    setConfirming(false);
    try {
      const result = await invoke('rotateToken');
      if (result && result.error) setError(result.error);
      else {
        setFresh(result);
        await load();
      }
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  if (error) return <SectionMessage appearance="error" title="Test Impact setup">{error}</SectionMessage>;
  if (!setup) return <Spinner label="Loading setup" />;

  return (
    <Stack space="space.300">
      <Stack space="space.100">
        <Heading size="medium">Connect your CI to Test Impact</Heading>
        <Text>
          Your CI posts each Playwright JSON report to this site's upload URL with a token. Test Impact
          then shows, on each Jira issue, which tests the issue's branch or pull request broke, fixed or
          made flaky. Reports are stored in this Jira site only.
        </Text>
      </Stack>

      <Stack space="space.100">
        <Heading size="small">1. Upload URL</Heading>
        <Text>Save this as the TEST_IMPACT_URL secret in your CI.</Text>
        <CodeBlock language="text" text={setup.url} />
      </Stack>

      <Stack space="space.100">
        <Inline space="space.100" alignBlock="center">
          <Heading size="small">2. Ingest token</Heading>
          {setup.hasToken ? (
            <Lozenge appearance="success">{`Active since ${setup.tokenCreatedAt ? setup.tokenCreatedAt.slice(0, 10) : 'earlier'}`}</Lozenge>
          ) : (
            <Lozenge appearance="removed">Not created</Lozenge>
          )}
        </Inline>

        {fresh ? (
          <SectionMessage appearance="warning" title="Copy the token now">
            <Text>Save it as the INGEST_TOKEN secret in your CI. It is shown only this once; Test Impact keeps only a fingerprint of it.</Text>
            <CodeBlock language="text" text={fresh.token} />
          </SectionMessage>
        ) : setup.hasToken ? (
          <Text>The token can't be shown again. If it was lost or leaked, make a new one: the old one stops working at once, so update your CI secret right after.</Text>
        ) : (
          <Text>
            {setup.usingSharedToken
              ? 'This site still accepts the developer token from the app settings. Make a site token to replace it.'
              : 'Uploads are refused until you make a token.'}
          </Text>
        )}

        {confirming ? (
          <SectionMessage appearance="warning" title="Replace the token?">
            <Text>Uploads using the current token will be refused until your CI has the new one.</Text>
            <Inline space="space.100">
              <Button appearance="danger" onClick={makeToken} isDisabled={busy}>Replace token</Button>
              <Button appearance="subtle" onClick={() => setConfirming(false)}>Cancel</Button>
            </Inline>
          </SectionMessage>
        ) : (
          <Inline>
            <Button
              appearance={setup.hasToken ? 'default' : 'primary'}
              isDisabled={busy}
              onClick={() => (setup.hasToken ? setConfirming(true) : makeToken())}
            >
              {setup.hasToken ? 'Make a new token' : 'Make token'}
            </Button>
          </Inline>
        )}
      </Stack>

      <Stack space="space.100">
        <Heading size="small">3. Add the upload step</Heading>
        <Text>
          After your Playwright tests run with the JSON reporter, add this step (GitHub Actions shown).
          Replace PROJECTKEY with your Jira project key, and name branches after issues, like PROJECTKEY-12-fix-cart.
        </Text>
        <CodeBlock language="yaml" text={uploadStep('PROJECTKEY')} />
      </Stack>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
