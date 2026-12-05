/**
 * Zustand store for BackendSession(s) (AGENT_BUILD_SPEC.md §3.1/3.2). A web user may be signed in to
 * several backend URLs; each backend's account/session is stored separately and persisted to IndexedDB.
 * Signing out removes only that backend's session token.
 */
import { create } from 'zustand';
import type { Account, MembershipRef } from '../api/spliter-api';
import { dbDelete, dbGetAll, dbSet } from './database';

export type BackendSession = {
  backendId: string;       // stable safe hash/key for the /exec URL
  scriptUrl: string;       // visible only in admin/setup flows
  email: string;
  salt: string;
  sessionToken: string;
  account: Account;
  memberships: MembershipRef[];
};

interface SessionState {
  sessions: Record<string, BackendSession>;
  hydrated: boolean;
  hydrate: () => Promise<void>;
  upsert: (session: BackendSession) => Promise<void>;
  remove: (backendId: string) => Promise<void>;
  get: (backendId: string) => BackendSession | undefined;
}

export const useSessionStore = create<SessionState>((set, get) => ({
  sessions: {},
  hydrated: false,
  hydrate: async () => {
    const all = await dbGetAll<BackendSession>('sessions');
    set({ sessions: Object.fromEntries(all.map(s => [s.backendId, s])), hydrated: true });
  },
  upsert: async (session) => {
    set(s => ({ sessions: { ...s.sessions, [session.backendId]: session } }));
    await dbSet('sessions', session.backendId, session);
  },
  remove: async (backendId) => {
    set(s => { const { [backendId]: _removed, ...rest } = s.sessions; return { sessions: rest }; });
    await dbDelete('sessions', backendId);
  },
  get: (backendId) => get().sessions[backendId],
}));

/** Stable, URL-safe key for a script `/exec` address: used as `backendId` everywhere. */
export async function backendIdFor(scriptUrl: string): Promise<string> {
  const bytes = new TextEncoder().encode(scriptUrl.trim());
  const digest = await crypto.subtle.digest('SHA-256', bytes as BufferSource);
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}
