import { useState } from 'react';
import type { SpliterClient } from '../api/spliterClient.ts';
import { call, callIn } from '../api/typed.ts';
import type { HomeResult } from '../api/spliter-api.d.ts';
import { cacheKey } from '../store.ts';
import { useAuth } from '../auth.ts';
import { Link } from '../router.tsx';
import { HelpTip, Notice, Spinner, errMsg, useLoad } from './common.tsx';

const EMOJI = ['🙂', '😎', '🤓', '🦊', '🐼', '🐯', '🦁', '🐸', '🐙', '🦄', '🌻', '🍕', '⚽', '🎧', '🚀', '🌈'];
const COLORS = ['#6366f1', '#14b8a6', '#f43f5e', '#f59e0b', '#22c55e', '#64748b'];

export function ProfilePage({ client }: { client: SpliterClient }) {
  const { saved } = useAuth();
  const home = useLoad<HomeResult>(cacheKey.home, () => call(client, 'home'), [client]);
  const acct = home.data?.account;
  const [avatar, setAvatar] = useState<string | null>(null);
  const [color, setColor] = useState<string | null>(null);
  const [display, setDisplay] = useState<string | null>(null);
  const [groupNames, setGroupNames] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!acct) return <section className="card">{home.error ? <Notice kind="error">{home.error}</Notice> : <Spinner />}</section>;
  const a = avatar ?? acct.avatar ?? '🙂', c = color ?? acct.color ?? COLORS[0], d = display ?? acct.displayName;

  const guard = async (fn: () => Promise<void>) => {
    setBusy(true); setError(null); setMsg(null);
    try { await fn(); home.reload(); } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  };
  const save = () => guard(async () => { await call(client, 'updateProfile', { displayName: d.trim(), avatar: a, color: c }); setMsg('Saved'); });

  return (
    <>
      <header className="row between"><h1>Profile</h1><Link to="/account">Account</Link></header>
      {error && <Notice kind="error">{error}</Notice>}
      {msg && <Notice>{msg}</Notice>}
      <section className="card">
        <p><span aria-hidden="true" style={{ background: c, borderRadius: 999, padding: '6px 10px', fontSize: 24 }}>{a}</span></p>
        <div className="seg" role="group" aria-label="Avatar">
          {EMOJI.map(e => <button key={e} type="button" className="secondary" aria-pressed={a === e} aria-label={`Avatar ${e}`} onClick={() => setAvatar(e)}>{e}</button>)}
        </div>
        <div className="seg" role="group" aria-label="Colour">
          {COLORS.map(x => <button key={x} type="button" className="secondary" aria-pressed={c === x} aria-label={`Colour ${x}`} style={{ background: x, minWidth: 44 }} onClick={() => setColor(x)}>{c === x ? '✓' : ''}</button>)}
        </div>
        <label>Display name<input value={d} maxLength={40} onChange={e => setDisplay(e.target.value)} /></label>
        <label>Username<input value={`@${saved?.username ?? acct.username}`} readOnly /></label>
        <p className="muted small">Why can't I change it? Your username is what you sign in with, so it stays fixed. <HelpTip topic="recoveryCode" /></p>
        <button type="button" disabled={busy || !d.trim()} onClick={save}>Save profile</button>
      </section>

      {home.data && home.data.groups.length > 0 && (
        <section className="card">
          <h2>Name in each group</h2>
          {home.data.groups.filter(g => g.kind !== 'PERSONAL').map(g => {
            const v = groupNames[g.groupId] ?? '';
            return (
              <form key={g.groupId} className="row" onSubmit={e => { e.preventDefault(); if (v.trim()) void guard(async () => { await callIn(client, g.groupId, 'renameMember', { name: v.trim() }); setGroupNames(n => ({ ...n, [g.groupId]: '' })); setMsg(`Renamed in ${g.name}`); }); }}>
                <input aria-label={`Your name in ${g.name}`} placeholder={`${g.name}: new name`} value={v} maxLength={40} onChange={e => setGroupNames(n => ({ ...n, [g.groupId]: e.target.value }))} />
                <button type="submit" className="secondary" disabled={busy || !v.trim()}>Rename</button>
              </form>
            );
          })}
        </section>
      )}
    </>
  );
}
