import { useEffect, useRef, useState, type ReactNode } from 'react';
import { SpliterError } from '../api/spliterClient.ts';
import { cacheGet, cachePut } from '../store.ts';
import { Link } from '../router.tsx';
import { HELP } from './helpTopics.ts';

export function errMsg(e: unknown): string {
  if (e instanceof SpliterError) {
    if (e.code === 'ACCOUNT_LOCKED') return 'Too many wrong tries. Try again in 15 minutes.';
    if (e.code === 'RATE_LIMITED') return 'Too many requests. Wait a moment and try again.';
    return e.message;
  }
  return e instanceof Error ? e.message : 'Something went wrong';
}

export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export function Notice({ kind = 'info', children }: { kind?: 'info' | 'error' | 'warn'; children: ReactNode }) {
  return <p className={`notice ${kind}`} role={kind === 'error' ? 'alert' : undefined}>{children}</p>;
}

export function Spinner({ label = 'Loading…' }: { label?: string }) {
  return <p className="muted" role="status">{label}</p>;
}

/** ⓘ button that opens a small popover. Esc or a second tap closes it. */
export function HelpTip({ topic }: { topic: string }) {
  const [open, setOpen] = useState(false);
  const h = HELP[topic];
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [open]);
  if (!h) return null;
  const id = `help-${topic}`;
  return (
    <span className="helptip">
      <button type="button" className="info" aria-label={`Help: ${h.title}`} aria-expanded={open} aria-describedby={open ? id : undefined} onClick={() => setOpen(o => !o)}>ⓘ</button>
      {open && <span className="pop" role="note" id={id}><strong>{h.title}</strong><br />{h.body} <Link to={`/help/${topic}`}>Learn more</Link></span>}
    </span>
  );
}

/** Refresh button with spinner state and an "Updated … ago" caption. */
export function RefreshButton({ onRefresh, loading, updatedAt }: { onRefresh: () => void; loading: boolean; updatedAt?: number }) {
  const [, force] = useState(0);
  useEffect(() => { const t = setInterval(() => force(n => n + 1), 30000); return () => clearInterval(t); }, []);
  const mins = updatedAt ? Math.floor((Date.now() - updatedAt) / 60000) : null;
  return (
    <span className="row">
      <button type="button" className="secondary" onClick={onRefresh} disabled={loading} aria-label="Refresh">{loading ? 'Refreshing…' : '↻ Refresh'}</button>
      {mins !== null && <span className="muted small">Updated {mins < 1 ? 'just now' : `${mins} min ago`}</span>}
    </span>
  );
}

/** Loads on mount and when `deps` change. Shows the cached answer first, and falls back to it when offline. */
export function useLoad<T>(key: string | null, fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(() => (key ? cacheGet<T>(key) : null));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);
  const [tick, setTick] = useState(0);
  const [updatedAt, setUpdatedAt] = useState<number | undefined>(undefined);
  const fnRef = useRef(fn);
  fnRef.current = fn;

  useEffect(() => {
    let live = true;
    setLoading(true);
    fnRef.current()
      .then(d => {
        if (!live) return;
        setData(d); setError(null); setOffline(false); setUpdatedAt(Date.now());
        if (key) cachePut(key, d);
      })
      .catch(e => {
        if (!live) return;
        if (e instanceof SpliterError && e.code === 'NETWORK') setOffline(true); else setError(errMsg(e));
      })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);

  const updatedRef = useRef(updatedAt);
  updatedRef.current = updatedAt;
  useEffect(() => {
    const onRefresh = () => setTick(t => t + 1);
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      if (!updatedRef.current || Date.now() - updatedRef.current > 30000) setTick(t => t + 1);
    };
    window.addEventListener('spliter:refresh', onRefresh);
    document.addEventListener('visibilitychange', onVisible);
    return () => { window.removeEventListener('spliter:refresh', onRefresh); document.removeEventListener('visibilitychange', onVisible); };
  }, []);

  return { data, error, loading, offline, updatedAt, reload: () => setTick(t => t + 1) };
}
