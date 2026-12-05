/**
 * Demo mode entry/exit (AGENT_BUILD_SPEC.md §14). `startDemo()` seeds a session under the fixed
 * `DEMO_BACKEND_ID` and pre-registers the in-memory `DemoClient` so every screen works unmodified.
 * Demo state is never persisted to IndexedDB beyond the ordinary session/space stores (which is fine —
 * on exit those entries are explicitly removed, and the underlying data always resets on reload because
 * it lives only in `features/demo/data.ts` module variables).
 */
import { clientRegistry } from '@/api/client';
import { useCurrentBackendStore } from '@/store/currentBackend';
import { useSessionStore } from '@/store/session';
import { useSpacesStore } from '@/store/spaces';
import { demoClient } from './DemoClient';
import { DEMO_BACKEND_ID, DEMO_GROUP_ID, DEMO_LEDGER_ID, demoGroup, demoMembers, resetDemoData } from './data';

export { DEMO_BACKEND_ID } from './data';

export function isDemoBackend(backendId: string | null | undefined): boolean {
  return backendId === DEMO_BACKEND_ID;
}

export async function startDemo(): Promise<void> {
  resetDemoData();
  clientRegistry.register(DEMO_BACKEND_ID, demoClient);
  await useSessionStore.getState().upsert({
    backendId: DEMO_BACKEND_ID,
    scriptUrl: 'demo://local',
    email: 'demo@example.com',
    salt: '',
    sessionToken: 'demo-session',
    account: { accountId: 'demo-you', email: 'demo@example.com', displayName: demoMembers[0].name, avatar: '🙂', color: '#6366f1', prefs: {} },
    memberships: [
      { userId: 'demo-you', groupId: DEMO_GROUP_ID, groupName: demoGroup.name, role: 'Admin', isAdmin: true, kind: 'GROUP' },
      { userId: 'self', groupId: DEMO_LEDGER_ID, groupName: 'Ledger', role: 'Admin', isAdmin: true, kind: 'PERSONAL' },
    ],
  });
  await useCurrentBackendStore.getState().set(DEMO_BACKEND_ID);
  await useSpacesStore.getState().setSelected(null);
}

export async function exitDemo(): Promise<void> {
  clientRegistry.drop(DEMO_BACKEND_ID);
  await useSessionStore.getState().remove(DEMO_BACKEND_ID);
  if (useCurrentBackendStore.getState().backendId === DEMO_BACKEND_ID) await useCurrentBackendStore.getState().set(null);
  const spaces = useSpacesStore.getState();
  if (spaces.lastAdd?.backendId === DEMO_BACKEND_ID) await spaces.clearLastAdd();
  await useSpacesStore.getState().setSelected(null);
  resetDemoData();
}
