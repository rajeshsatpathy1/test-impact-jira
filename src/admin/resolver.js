// Resolver for the admin setup page only. Kept apart from the issue panel's resolver so the
// panel (which any user can open) has no way to call these functions, and each call also checks
// that the current user is a Jira admin.
import Resolver from '@forge/resolver';
import { getSetup, isJiraAdmin, rotateToken } from '../setup';

const resolver = new Resolver();

async function adminOnly(work) {
  if (!(await isJiraAdmin())) return { error: 'Only Jira admins can set up Test Impact.' };
  return work();
}

resolver.define('getSetup', () => adminOnly(getSetup));
resolver.define('rotateToken', () => adminOnly(rotateToken));

export const handler = resolver.getDefinitions();
