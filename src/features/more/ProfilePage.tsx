import { useState } from 'react';
import { useClient } from '@/api/useClient';
import { SpliterError } from '@/api/client';
import { useSessionStore } from '@/store/session';
import { useCurrentBackendStore } from '@/store/currentBackend';
import { isDemoBackend } from '@/features/demo';

/** Edit the account display name. */
export default function ProfilePage() {
  const backendId = useCurrentBackendStore((s) => s.backendId);
  const session = useSessionStore((s) => (backendId ? s.sessions[backendId] : undefined));
  const client = useClient(backendId ?? '', session?.scriptUrl ?? '', session?.sessionToken ?? null);
  const [name, setName] = useState(session?.account.displayName ?? '');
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
        const result = await client.call('updateProfile', { displayName: name.trim() });
        await useSessionStore.getState().upsert({ ...session, account: result.account });
      }
      setMessage('Saved');
    } catch (e) {
      setMessage(e instanceof SpliterError ? e.message : "Couldn't save your profile");
    } finally {
      setBusy(false);
    }
  }

  const dirty = name.trim() !== (session.account.displayName ?? '');
  const failed = message !== null && message !== 'Saved';

  return (
    <main className="profile-page settings-page settings-page--flow">
      <h1>Profile</h1>
      <section className="form-card profile-hero">
        <span className="profile-page__preview" aria-hidden="true">{name.trim().charAt(0).toUpperCase() || '?'}</span>
        <div className="profile-hero__text">
          <strong>{name.trim() || 'Your name'}</strong>
          <span>{session.account.email}</span>
        </div>
      </section>
      <form className="profile-form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <section className="form-card">
          <h2 className="form-card__title">Display name</h2>
          <input id="profile-name" aria-label="Display name" autoComplete="name" value={name} maxLength={40} aria-invalid={failed && !name.trim()} onChange={(e) => { setName(e.target.value); setMessage(null); }} />
          <p className="profile-form__hint">{name.length}/40 · Shown to the people you share groups with.</p>
        </section>
        <div className="profile-form__actions">
          <button className="button button--primary" type="submit" disabled={busy || !dirty}>{busy ? 'Saving…' : 'Save changes'}</button>
          {dirty && !busy && <button className="button" type="button" onClick={() => { setName(session.account.displayName ?? ''); setMessage(null); }}>Discard</button>}
          <p role="status" className={failed ? 'profile-form__status profile-form__status--error' : 'profile-form__status'}>{message === 'Saved' ? '✓ Saved' : message}</p>
        </div>
      </form>
    </main>
  );
}
