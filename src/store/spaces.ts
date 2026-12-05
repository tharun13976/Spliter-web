/**
 * Tracks the selected Space (destination) and last Add destination (AGENT_BUILD_SPEC.md §3.1/9.1).
 * Never infer the Ledger or Add destination from only the currently open group: every write request
 * must be built from this explicit destination `Space`, so a personal entry can never be sent to a group.
 */
import { create } from 'zustand';
import type { Role } from '../api/spliter-api';
import { dbDelete, dbGet, dbSet } from './database';

export type Space = {
  backendId: string;
  groupId: string;
  userId: string;
  kind: 'GROUP' | 'PERSONAL';
  groupName: string;
  role: Role;
};

const SELECTED_KEY = 'selected';
const LAST_ADD_KEY = 'lastAdd';

interface SpacesState {
  selected: Space | null;
  lastAdd: Space | null;
  hydrated: boolean;
  hydrate: () => Promise<void>;
  setSelected: (space: Space | null) => Promise<void>;
  setLastAdd: (space: Space) => Promise<void>;
  clearLastAdd: () => Promise<void>;
}

export const useSpacesStore = create<SpacesState>((set) => ({
  selected: null,
  lastAdd: null,
  hydrated: false,
  hydrate: async () => {
    const [selected, lastAdd] = await Promise.all([
      dbGet<Space>('spaces', SELECTED_KEY),
      dbGet<Space>('spaces', LAST_ADD_KEY),
    ]);
    set({ selected: selected ?? null, lastAdd: lastAdd ?? null, hydrated: true });
  },
  setSelected: async (space) => {
    set({ selected: space });
    if (space) await dbSet('spaces', SELECTED_KEY, space);
    else await dbDelete('spaces', SELECTED_KEY);
  },
  setLastAdd: async (space) => {
    set({ lastAdd: space });
    await dbSet('spaces', LAST_ADD_KEY, space);
  },
  clearLastAdd: async () => {
    set({ lastAdd: null });
    await dbDelete('spaces', LAST_ADD_KEY);
  },
}));

/** Build authenticated request params from an explicit destination Space — never from the open route. */
export const spaceParams = (space: Space) => ({ groupId: space.groupId });
