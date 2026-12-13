// Per-site setup (Marketplace readiness, phase 1): every Jira site that installs the app gets its
// own ingest token, made by a Jira admin on the app's admin page. Before this, one token lived in
// a Forge environment variable shared by every site, and only the developer could set it.
//
// Only a SHA-256 hash of the token is stored (as a KVS secret). The token itself is shown to the
// admin once, when it is made, and can't be read back: if it is lost, the admin makes a new one,
// which also turns the old one off.
import api, { route, webTrigger } from '@forge/api';
import { kvs } from '@forge/kvs';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export const TOKEN_HASH_KEY = 'setup:ingest-token-sha256';
const TOKEN_META_KEY = 'setup:ingest-token-meta';
const WEBTRIGGER_KEY = 'ingest-webtrigger';

export const hashToken = (token) => createHash('sha256').update(token).digest('hex');

/** 256 random bits as hex; long enough that guessing is not a concern. */
export const newToken = () => randomBytes(32).toString('hex');

/** Read the token header (Forge passes header values as arrays). */
export function providedToken(headers) {
  const raw = (headers && (headers['x-test-impact-token'] || headers['X-Test-Impact-Token'])) || [];
  const value = Array.isArray(raw) ? raw[0] : raw;
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/** Constant-time check of the header against a stored hash. Fails closed. */
export function tokenMatchesHash(headers, storedHashHex) {
  const value = providedToken(headers);
  if (!value || typeof storedHashHex !== 'string' || !/^[0-9a-f]{64}$/.test(storedHashHex)) return false;
  return timingSafeEqual(Buffer.from(hashToken(value), 'hex'), Buffer.from(storedHashHex, 'hex'));
}

/** The stored hash of this site's token, or undefined when an admin has not made one yet. */
export const siteTokenHash = () => kvs.getSecret(TOKEN_HASH_KEY);

/** Jira admins only: checked as the current user, whatever page the call came from. */
export async function isJiraAdmin() {
  const response = await api.asUser().requestJira(route`/rest/api/3/mypermissions?permissions=ADMINISTER`);
  if (!response.ok) return false;
  const body = await response.json();
  return Boolean(body && body.permissions && body.permissions.ADMINISTER && body.permissions.ADMINISTER.havePermission);
}

/** What the admin page shows: this site's upload URL and whether a token exists. */
export async function getSetup() {
  const [url, hash, meta] = await Promise.all([
    webTrigger.getUrl(WEBTRIGGER_KEY),
    siteTokenHash(),
    kvs.get(TOKEN_META_KEY),
  ]);
  return {
    url: url.replace(/\/+$/, ''),
    hasToken: Boolean(hash),
    tokenCreatedAt: (hash && meta && meta.createdAt) || null,
    // The developer's shared variable only counts while this site has no token of its own.
    usingSharedToken: !hash && Boolean(process.env.INGEST_TOKEN),
  };
}

/** Make a new token for this site. The old one stops working at once. */
export async function rotateToken() {
  const token = newToken();
  const createdAt = new Date().toISOString();
  await kvs.setSecret(TOKEN_HASH_KEY, hashToken(token));
  await kvs.set(TOKEN_META_KEY, { createdAt });
  return { token, createdAt };
}
