import { useNavigate } from 'react-router-dom';
import { useClient } from '@/api/useClient';
import { useSessionStore } from '@/store/session';
import { useCurrentBackendStore } from '@/store/currentBackend';
import { isDemoBackend } from '@/features/demo';

/** Signs out of the current backend (best effort on the server) and returns to Welcome. */
export function useSignOut() {
  const backendId = useCurrentBackendStore((s) => s.backendId);
  const session = useSessionStore((s) => (backendId ? s.sessions[backendId] : undefined));
  const removeSession = useSessionStore((s) => s.remove);
  const setCurrentBackend = useCurrentBackendStore((s) => s.set);
  const navigate = useNavigate();
  const client = useClient(backendId ?? '', session?.scriptUrl ?? '', session?.sessionToken ?? null);

  return async function signOut() {
    if (!backendId) return;
    if (!window.confirm('Sign out of Spliter?')) return;
    if (!isDemoBackend(backendId)) {
      try { await client.logout(); } catch { /* the local session is still removed */ }
    }
    await removeSession(backendId);
    await setCurrentBackend(null);
    navigate('/welcome');
  };
}
