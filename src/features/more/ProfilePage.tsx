import { useState } from 'react';
import { useClient } from '@/api/useClient';
import { SpliterError } from '@/api/client';
import { useSessionStore } from '@/store/session';
import { useCurrentBackendStore } from '@/store/currentBackend';
import { isDemoBackend } from '@/features/demo';

const AVATARS = ['🙂', '😎', '🧑', '👩', '🧔', '🦊', '🐼', '🐯', '🦁', '🐸', '🚀', '🌟'];
const COLORS = ['#6366f1', '#14b8a6', '#f43f5e', '#f59e0b', '#22c55e', '#64748b', '#8b5cf6', '#0ea5e9'];

/** Edit display name, avatar emoji and colour (Android Profile screen). */
export default function ProfilePage() {
  const backendId = useCurrentBackendStore((s) => s.backendId);
  const session = useSessionStore((s) => (backendId ? s.sessions[backendId] : undefined));
  const client = useClient(backendId ?? '', session?.scriptUrl ?? '', session?.sessionToken ?? null);
  const [name, setName] = useState(session?.account.displayName ?? '');
  const [avatar, setAvatar] = useState(session?.account.avatar ?? AVATARS[0]);
  const [color, setColor] = useState(session?.account.color ?? COLORS[0]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  if (!backendId || !session) return <main><h1>Profile</h1><p>You're not signed in.</p></main>;
  const demo = isDemoBackend(backendId);

  async function save() {
    if (!session) return;
    if (!name.trim()) { setMessage('Enter a name'); return; }
    setBusy(true);
    setMessage(null);
    try {
      if (!demo) {
        const result = await client.call('updateProfile', { displayName: name.trim(), avatar, color });
        await useSessionStore.getState().upsert({ ...session, account: result.account });
      }
      setMessage('Saved');
    } catch (e) {
      setMessage(e instanceof SpliterError ? e.message : "Couldn't save your profile");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="profile-page settings-page settings-page--flow">
      <h1>Profile</h1>
      <div className="form-card">
      <p className="profile-page__preview" style={{ background: color }} aria-hidden="true">{avatar}</p>
      <label htmlFor="profile-name">Name</label>
      <input id="profile-name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
      <h2 className="form-card__title">Avatar</h2>
      <div className="chip-row" role="group" aria-label="Avatar">
        {AVATARS.map((a) => <button type="button" className="chip" key={a} aria-pressed={avatar === a} aria-label={`Avatar ${a}`} onClick={() => setAvatar(a)}>{a}</button>)}
      </div>
      <h2 className="form-card__title">Colour</h2>
      <div className="chip-row" role="group" aria-label="Colour">
        {COLORS.map((c) => <button type="button" className="chip swatch" key={c} aria-pressed={color === c} aria-label={`Colour ${c}`} style={{ background: c }} onClick={() => setColor(c)} />)}
      </div>
      </div>
      <button className="button button--primary button--block" type="button" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
      {message && <p role="status">{message}</p>}
    </main>
  );
}
