import { useCurrentBackendStore } from '@/store/currentBackend';
import { useSessionStore, type BackendSession } from '@/store/session';

/** The session for the current backend, using the same rule as `AppShell`. `hydrated` is false until both stores have loaded. */
export function useCurrentSession(): { hydrated: boolean; session: BackendSession | undefined } {
  const backendId = useCurrentBackendStore((s) => s.backendId);
  const currentHydrated = useCurrentBackendStore((s) => s.hydrated);
  const sessionHydrated = useSessionStore((s) => s.hydrated);
  const session = useSessionStore((s) => (backendId ? s.sessions[backendId] : undefined));
  return { hydrated: currentHydrated && sessionHydrated, session };
}
