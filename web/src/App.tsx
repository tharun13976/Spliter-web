import { useEffect, useState } from 'react';
import { consentNeeded, loadConsent, syncConsent } from './consent.ts';
import { ConsentScreen } from './ui/Consent.tsx';
import { PrivacyCenterPage } from './ui/PrivacyCenter.tsx';
import { useAuth } from './auth.ts';
import { useBillsDue } from './billsBadge.ts';
import { Link, navigate, useRoute } from './router.tsx';
import { AuthScreen } from './ui/AuthScreen.tsx';
import { AccountPage } from './ui/Account.tsx';
import { AddPage, HomePage } from './ui/Home.tsx'; // NewGroupPage: create-group flow disabled on web for now
import { GroupPage } from './ui/Group.tsx';
import { JoinPage } from './ui/Join.tsx';
import { HelpPage } from './ui/Help.tsx';
import { ProfilePage } from './ui/Profile.tsx';
import { PersonalPage } from './ui/Personal.tsx';
import { SignInLink } from './ui/SignInLink.tsx';
import { DeleteAccountPage, PrivacyPage } from './ui/StaticPages.tsx';

function InstallHint() {
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const standalone = (navigator as unknown as { standalone?: boolean }).standalone || matchMedia('(display-mode: standalone)').matches;
  if (!ios || standalone || localStorage.getItem('spliter.hint.install')) return null;
  return (
    <p className="notice info">
      Install: tap Share, then <strong>Add to Home Screen</strong>. <button type="button" className="link" onClick={() => { localStorage.setItem('spliter.hint.install', '1'); navigate(location.pathname + location.search, true); }}>Got it</button>
    </p>
  );
}

/** Shown when a new service worker has installed and is waiting. */
function UpdateBanner() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  useEffect(() => {
    const on = (e: Event) => setWaiting((e as CustomEvent<ServiceWorker>).detail);
    window.addEventListener('spliter:update', on);
    return () => window.removeEventListener('spliter:update', on);
  }, []);
  if (!waiting) return null;
  return (
    <p className="notice info" role="status">
      A new version is available. <button type="button" className="link" onClick={() => { waiting.postMessage('SKIP_WAITING'); }}>Refresh</button>
    </p>
  );
}

const TABS = [
  { to: '/', icon: '🏠', label: 'Home' },
  { to: '/add', icon: '➕', label: 'Add' },
  { to: '/personal', icon: '💰', label: 'Personal' },
  { to: '/account', icon: '👤', label: 'Account' },
];

function TabNav({ path }: { path: string }) {
  const billsDue = useBillsDue();
  const active = (to: string) => (to === '/' ? path === '/' || path.startsWith('/group/') : path === to);
  return (
    <nav className="tabs" aria-label="Main">
      {TABS.map(t => (
        <Link key={t.to} to={t.to} className={active(t.to) ? 'tab on' : 'tab'}>
          <span aria-hidden="true">{t.icon}</span><span>{t.label}</span>
          {t.to === '/personal' && billsDue > 0 && <span className="badge" role="status" aria-label={`${billsDue} bills due`}>{billsDue}</span>}
        </Link>
      ))}
    </nav>
  );
}

/** Pull down at the top of the page to refresh the open screen. */
function usePullToRefresh() {
  useEffect(() => {
    let startY: number | null = null;
    let dy = 0;
    const start = (e: TouchEvent) => { startY = window.scrollY <= 0 ? e.touches[0].clientY : null; dy = 0; };
    const move = (e: TouchEvent) => { if (startY !== null) dy = e.touches[0].clientY - startY; };
    const end = () => {
      if (startY !== null && dy > 80) window.dispatchEvent(new Event('spliter:refresh'));
      startY = null; dy = 0;
    };
    window.addEventListener('touchstart', start, { passive: true });
    window.addEventListener('touchmove', move, { passive: true });
    window.addEventListener('touchend', end);
    return () => { window.removeEventListener('touchstart', start); window.removeEventListener('touchmove', move); window.removeEventListener('touchend', end); };
  }, []);
}

export function App() {
  usePullToRefresh();
  const { path, search } = useRoute();
  const { saved, client, signIn, signOut } = useAuth();

  useEffect(() => { navigator.storage?.persist?.().catch(() => {}); }, []);

  const [consent, setConsent] = useState(loadConsent);
  const needConsent = consentNeeded(consent);

  // After sign-in, copy the consent record to the account (best effort, once per session).
  useEffect(() => {
    if (client && consent && !needConsent) void syncConsent(client as unknown as { call(a: string, p: object): Promise<unknown> }, consent);
  }, [client, consent, needConsent]);

  let body;
  if (path === '/privacy') body = <PrivacyPage />;
  else if (path === '/delete-account') body = <DeleteAccountPage />;
  else if (path.startsWith('/help/')) body = <HelpPage topic={decodeURIComponent(path.slice(6))} />;
  else if (needConsent) body = <ConsentScreen onDone={setConsent} />;
  else if (path === '/join') body = <JoinPage search={search} />;
  else if (path === '/signin' && !client) body = <SignInLink search={search} onDone={signIn} />;
  else if (!client || !saved) body = <AuthScreen onDone={signIn} />;
  else if (path === '/account') body = <AccountPage client={client} />;
  else if (path === '/personal') body = <PersonalPage client={client} />;
  else if (path === '/profile') body = <ProfilePage client={client} />;
  else if (path === '/privacy-center') body = <PrivacyCenterPage client={client} />;
  // else if (path === '/new') body = <NewGroupPage client={client} displayName={saved.displayName} />;
  else if (path === '/add') body = <AddPage client={client} search={search} />;
  else if (path.startsWith('/group/')) body = <GroupPage client={client} groupId={decodeURIComponent(path.slice(7))} url={saved.url} />;
  else body = <HomePage client={client} url={saved.url} />;

  return (
    <>
      <a href="#main" className="skip-link" onClick={e => { e.preventDefault(); document.getElementById('main')?.focus(); }}>Skip to content</a>
      <UpdateBanner />
      <header className="top">
        <Link to="/" className="brand">Spliter</Link>
        {client && <nav><Link to="/account">Account</Link> <button type="button" className="link" onClick={() => signOut()}>Sign out</button></nav>}
      </header>
      <main id="main" tabIndex={-1}>
        <InstallHint />
        {body}
      </main>
      <footer>
        <Link to="/privacy">Privacy policy</Link> · <Link to="/delete-account">Delete account</Link>
        <div className="muted small">Your data goes only to your own Google Sheet. No cookies, no analytics.</div>
      </footer>
      {client && saved && <TabNav path={path} />}
    </>
  );
}
