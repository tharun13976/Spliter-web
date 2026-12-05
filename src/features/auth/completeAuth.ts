/**
 * Shared "an AuthResult came back" step for sign-up, sign-in and forgot-password
 * (AGENT_BUILD_SPEC.md §6.2-§6.4): persist the per-backend session and make it the current backend.
 */
import type { AuthResult } from '@/api/spliter-api';
import { backendIdFor, useSessionStore } from '@/store/session';
import { useCurrentBackendStore } from '@/store/currentBackend';

export async function completeAuth(scriptUrl: string, email: string, salt: string, result: AuthResult): Promise<string> {
  const backendId = await backendIdFor(scriptUrl);
  await useSessionStore.getState().upsert({
    backendId,
    scriptUrl,
    email,
    salt,
    sessionToken: result.session.token,
    account: result.account,
    memberships: result.memberships,
  });
  await useCurrentBackendStore.getState().set(backendId);
  return backendId;
}
