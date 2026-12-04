/**
 * Local consent cache (AGENT_BUILD_SPEC.md §3.2/§6.1). Lives in IndexedDB `meta`, never in a service
 * worker cache, analytics, or logs. Mirrored into account `prefs.consent` by the caller once an
 * account exists (see `updateProfile`), but this store is the source of truth for "has this browser
 * already seen and accepted the current policy".
 */
import { create } from 'zustand';
import { buildConsentRecord, needsConsent, type ConsentOptional, type ConsentRecord } from '../core/consent';
import { dbGet, dbSet } from './database';

const KEY = 'consent';

interface ConsentState {
  record: ConsentRecord | null;
  hydrated: boolean;
  hydrate: () => Promise<void>;
  accept: (optional?: Partial<ConsentOptional>) => Promise<ConsentRecord>;
  needsConsent: () => boolean;
}

export const useConsentStore = create<ConsentState>((set, get) => ({
  record: null,
  hydrated: false,
  hydrate: async () => {
    const record = await dbGet<ConsentRecord>('meta', KEY);
    set({ record: record ?? null, hydrated: true });
  },
  accept: async (optional) => {
    const record = buildConsentRecord(optional);
    set({ record });
    await dbSet('meta', KEY, record);
    return record;
  },
  needsConsent: () => needsConsent(get().record),
}));
