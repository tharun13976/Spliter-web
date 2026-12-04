/**
 * React-facing accessor for the shared per-backend `SpliterClient` (AGENT_BUILD_SPEC.md §3.1/§6.6).
 * Wires the client's `onSessionEnded` callback into `emitSessionEnded` so the shell can drop that
 * backend's session and route to sign-in without disturbing any other signed-in backend.
 */
import { useMemo } from 'react';
import { clientRegistry, SpliterClient } from './client';
import { emitSessionEnded } from '../store/authEvents';

export function useClient(backendId: string, scriptUrl: string, session: string | null): SpliterClient {
  return useMemo(
    () => clientRegistry.get(backendId, scriptUrl, session, { onSessionEnded: () => emitSessionEnded(backendId) }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [backendId, scriptUrl, session],
  );
}
