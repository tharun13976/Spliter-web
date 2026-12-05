/**
 * One `snapshot` call per group (AGENT_BUILD_SPEC.md §3.3, §8.2/§8.3): Balances and Expenses both read
 * from this single cached result instead of separate getGroup/listUsers/getTransactions/getBalances
 * calls. Last-good data renders immediately while a refresh runs in the background.
 */
import { useCallback, useEffect, useState } from 'react';
import type { Snapshot } from '@/api/spliter-api';
import { clientRegistry, SpliterClient, SpliterError } from '@/api/client';
import { cacheKeySnapshot, getCached, setCached } from '@/store/database';
import { useSessionStore } from '@/store/session';
import { emitSessionEnded } from '@/store/authEvents';

export function useSnapshot(backendId: string | undefined, groupId: string | undefined) {
  const session = useSessionStore((s) => (backendId ? s.sessions[backendId] : undefined));
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const client: SpliterClient | null = session
    ? clientRegistry.get(session.backendId, session.scriptUrl, session.sessionToken, {
        onSessionEnded: () => emitSessionEnded(session.backendId),
      })
    : null;

  const refresh = useCallback(async () => {
    if (!client || !backendId || !groupId) return;
    setLoading(true);
    setError(null);
    try {
      const result = await client.call('snapshot', { groupId });
      setSnapshot(result);
      setUpdatedAt(Date.now());
      await setCached(cacheKeySnapshot(backendId, groupId), result);
    } catch (e) {
      setError(e instanceof SpliterError ? e.message : "Couldn't refresh this group");
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backendId, groupId, session?.sessionToken]);

  useEffect(() => {
    if (!backendId || !groupId) return;
    let cancelled = false;
    (async () => {
      const cached = await getCached<Snapshot>(cacheKeySnapshot(backendId, groupId));
      if (cached && !cancelled) { setSnapshot(cached.data); setUpdatedAt(cached.updatedAt); }
      await refresh();
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backendId, groupId]);

  // Refetch when the tab becomes visible again, if the data is more than 30 s old.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && (!updatedAt || Date.now() - updatedAt > 30_000)) void refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [updatedAt, refresh]);

  return { snapshot, updatedAt, error, loading, refresh, client, session };
}
