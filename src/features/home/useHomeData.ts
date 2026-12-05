/**
 * Cross-backend Home data (AGENT_BUILD_SPEC.md §3.3, §8.1). One `home` call per signed-in backend,
 * run in parallel; a failed backend must not hide another backend's groups. Each backend's last-good
 * reply is cached so a failure (or offline) still shows "stale" data with an "Updated X ago" caption
 * and a per-backend retry — never all groups disappearing because one backend is unreachable.
 */
import { useCallback, useEffect, useState } from 'react';
import type { HomeResult } from '@/api/spliter-api';
import { clientRegistry, SpliterError } from '@/api/client';
import { cacheKeyHome, getCached, setCached } from '@/store/database';
import { useSessionStore, type BackendSession } from '@/store/session';
import { emitSessionEnded } from '@/store/authEvents';

export interface HomeEntry {
  backendId: string;
  scriptUrl: string;
  result: HomeResult | null;
  updatedAt: number | null;
  error: string | null;
  stale: boolean;
}

export function useHomeData() {
  const sessions = useSessionStore((s) => s.sessions);
  const hydrated = useSessionStore((s) => s.hydrated);
  const [entries, setEntries] = useState<Record<string, HomeEntry>>({});
  const [loading, setLoading] = useState(false);

  const loadOne = useCallback(async (session: BackendSession) => {
    const { backendId, scriptUrl, sessionToken } = session;
    const client = clientRegistry.get(backendId, scriptUrl, sessionToken, {
      onSessionEnded: () => emitSessionEnded(backendId),
    });
    const cached = await getCached<HomeResult>(cacheKeyHome(backendId));
    if (cached) {
      setEntries((prev) => ({ ...prev, [backendId]: { backendId, scriptUrl, result: cached.data, updatedAt: cached.updatedAt, error: null, stale: true } }));
    }
    try {
      const result = await client.call('home', {});
      await setCached(cacheKeyHome(backendId), result);
      setEntries((prev) => ({ ...prev, [backendId]: { backendId, scriptUrl, result, updatedAt: Date.now(), error: null, stale: false } }));
    } catch (e) {
      const message = e instanceof SpliterError ? e.message : "Couldn't refresh this backend";
      setEntries((prev) => ({
        ...prev,
        [backendId]: {
          backendId, scriptUrl,
          result: prev[backendId]?.result ?? cached?.data ?? null,
          updatedAt: prev[backendId]?.updatedAt ?? cached?.updatedAt ?? null,
          error: message, stale: true,
        },
      }));
    }
  }, []);

  const refresh = useCallback(async () => {
    const list = Object.values(sessions);
    if (list.length === 0) { setEntries({}); return; }
    setLoading(true);
    await Promise.allSettled(list.map(loadOne));
    setLoading(false);
  }, [sessions, loadOne]);

  useEffect(() => {
    if (hydrated) refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, Object.keys(sessions).join(',')]);

  return { entries: Object.values(entries), loading, refresh };
}
