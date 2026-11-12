import { createContext, createElement, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { SpliterClient } from './api/spliterClient.ts';
import { loadSaved, wipeCaches, writeSaved, type Saved } from './store.ts';

export interface SignInResult { url: string; username: string; displayName: string; salt: string; token: string }

interface Auth {
  /** Last account used (kept after sign-out to prefill the sign-in form). */
  saved: Saved | null;
  /** Present only while signed in. */
  client: SpliterClient | null;
  /** Why the user is looking at sign-in, e.g. the session ended. */
  notice: string | null;
  signIn(r: SignInResult): void;
  signOut(): Promise<void>;
  /** After deleting the account: remove everything stored here. */
  forget(): void;
  setSalt(salt: string): void;
}

const Ctx = createContext<Auth | null>(null);
export const useAuth = () => {
  const a = useContext(Ctx);
  if (!a) throw new Error('AuthProvider missing');
  return a;
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [saved, setSaved] = useState<Saved | null>(loadSaved);
  const [notice, setNotice] = useState<string | null>(null);

  const update = useCallback((s: Saved | null) => { writeSaved(s); setSaved(s); }, []);

  // The server said the session ended (signed out elsewhere, expired, password changed): show sign-in, keep the user's place.
  const endSession = useCallback(() => {
    setSaved(prev => {
      if (!prev) return prev;
      const next = { ...prev, session: null };
      writeSaved(next);
      return next;
    });
    setNotice('Your session ended. Please sign in again.');
  }, []);

  const client = useMemo(
    () => (saved?.session ? new SpliterClient(saved.url, saved.session, { onSessionEnded: endSession, deviceLabel: 'Web app' }) : null),
    [saved?.url, saved?.session, endSession],
  );

  const value: Auth = {
    saved, client, notice,
    signIn: r => { setNotice(null); update({ url: r.url, username: r.username, displayName: r.displayName, salt: r.salt, session: r.token }); },
    signOut: async () => {
      try { await client?.logout(); } catch { /* already ended or offline: sign out locally anyway */ }
      wipeCaches();
      setNotice(null);
      if (saved) update({ ...saved, session: null });
    },
    forget: () => { wipeCaches(); setNotice(null); update(null); },
    setSalt: salt => { if (saved) update({ ...saved, salt }); },
  };
  return createElement(Ctx.Provider, { value }, children);
}
