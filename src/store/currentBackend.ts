/**
 * Which backend the signed-in user is currently acting against (AGENT_BUILD_SPEC.md §3.1). A user may
 * hold sessions on several backends (`useSessionStore`); this is just the pointer the shell/auth guard
 * uses to decide which of those sessions is "the current one" for routes rendered outside a specific
 * group/Space context (e.g. Home, Account). Selecting a group/Ledger Space is tracked separately in
 * `useSpacesStore` and always carries its own `backendId` — never inferred from this pointer.
 */
import { create } from 'zustand';
import { dbDelete, dbGet, dbSet } from './database';

const KEY = 'currentBackendId';

interface CurrentBackendState {
  backendId: string | null;
  hydrated: boolean;
  hydrate: () => Promise<void>;
  set: (backendId: string | null) => Promise<void>;
}

export const useCurrentBackendStore = create<CurrentBackendState>((set) => ({
  backendId: null,
  hydrated: false,
  hydrate: async () => {
    const backendId = await dbGet<string>('meta', KEY);
    set({ backendId: backendId ?? null, hydrated: true });
  },
  set: async (backendId) => {
    set({ backendId });
    if (backendId) await dbSet('meta', KEY, backendId);
    else await dbDelete('meta', KEY);
  },
}));
