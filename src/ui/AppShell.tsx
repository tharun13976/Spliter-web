import { useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { BookOpen, House, LogOut, MoreHorizontal, PanelLeftClose, PanelLeftOpen, Plus, UsersRound, type LucideIcon } from 'lucide-react';
import { FEATURE_FLAGS } from '@/config/featureFlags';
import { useCurrentBackendStore } from '@/store/currentBackend';
import { useSessionStore } from '@/store/session';
import { onSessionEnded } from '@/store/authEvents';
import { useSignOut } from '@/features/auth/useSignOut';
import { exitDemo, isDemoBackend } from '@/features/demo';

type NavItem = {
  to: string;
  label: string;
  icon: LucideIcon;
  isAdd?: boolean;
};

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Home', icon: House },
  { to: '/groups', label: 'Groups', icon: UsersRound },
  { to: '/add', label: 'Add', icon: Plus, isAdd: true },
  // Ledger nav entry is entirely removed when the flag is off
  // (AGENT_BUILD_SPEC.md §19 Phase 1 shell + docs/FEATURE_FLAGS.md).
  ...(FEATURE_FLAGS.personalLedger
    ? [{ to: '/ledger', label: 'Ledger', icon: BookOpen } as NavItem]
    : []),
  { to: '/more', label: 'More', icon: MoreHorizontal },
];

/**
 * Main authenticated shell per AGENT_BUILD_SPEC.md §5.1:
 * - mobile (<=767px): bottom navigation with safe-area padding
 * - desktop/tablet: left rail with the same labels, content column max 720px
 */
const NAV_COLLAPSED_KEY = 'spliter.navCollapsed';

export function AppShell({ optional = false }: { optional?: boolean }) {
  const backendId = useCurrentBackendStore((s) => s.backendId);
  const currentBackendHydrated = useCurrentBackendStore((s) => s.hydrated);
  const sessionHydrated = useSessionStore((s) => s.hydrated);
  const hasSession = useSessionStore((s) => !!(backendId && s.sessions[backendId]));
  const removeSession = useSessionStore((s) => s.remove);
  const setCurrentBackend = useCurrentBackendStore((s) => s.set);
  const navigate = useNavigate();
  const signOut = useSignOut();
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem(NAV_COLLAPSED_KEY) === '1'; } catch { return false; }
  });
  const toggleCollapsed = () => setCollapsed((c) => {
    try { localStorage.setItem(NAV_COLLAPSED_KEY, c ? '0' : '1'); } catch { /* storage unavailable */ }
    return !c;
  });

  // AGENT_BUILD_SPEC.md §6.6: a session-ended signal invalidates only that backend's session and
  // sends the person to sign-in, without touching any other backend or route state.
  useEffect(() => onSessionEnded(async (endedId) => {
    await removeSession(endedId);
    if (endedId === useCurrentBackendStore.getState().backendId) {
      await setCurrentBackend(null);
      navigate('/sign-in');
    }
  }), [removeSession, setCurrentBackend, navigate]);

  if (!currentBackendHydrated || !sessionHydrated) return null;
  // Every shell route needs a signed-in backend; unauthenticated visitors go to Welcome.
  if (!hasSession) return optional ? <Outlet /> : <Navigate to="/welcome" replace />;

  const demo = isDemoBackend(backendId);

  return (
    <div className={['app-shell', demo && 'app-shell--demo', collapsed && 'app-shell--collapsed'].filter(Boolean).join(' ')}>
      {demo && (
        <div role="status" className="app-shell__demo-banner">
          <span>Demo mode — nothing here is saved or sent anywhere.</span>
          <button type="button" onClick={async () => { await exitDemo(); navigate('/welcome'); }}>Exit demo</button>
        </div>
      )}
      <nav className="app-nav" aria-label="Primary">
        <Link to="/" className="app-nav__brand" aria-label="Spliter home">
          <span className="app-nav__brand-mark"><img className="brand-logo" src="/icons/logo.png" alt="" /></span>
          <span className="app-nav__label">Spliter</span>
        </Link>
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            className="app-nav__item"
            aria-label={item.label}
          >
            {item.isAdd ? (
              <span className="app-nav__add-circle" aria-hidden="true">
                <item.icon size={22} strokeWidth={2.4} />
              </span>
            ) : (
              <item.icon className="app-nav__icon" size={20} strokeWidth={1.9} aria-hidden="true" />
            )}
            <span className="app-nav__label">{item.label}</span>
          </NavLink>
        ))}
        <button type="button" className="app-nav__signout" onClick={signOut}>
          <LogOut size={20} strokeWidth={1.9} aria-hidden="true" />
          <span className="app-nav__label">Sign out</span>
        </button>
        <button
          type="button"
          className="app-nav__toggle"
          onClick={toggleCollapsed}
          aria-expanded={!collapsed}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <PanelLeftOpen size={20} strokeWidth={1.9} aria-hidden="true" /> : <PanelLeftClose size={20} strokeWidth={1.9} aria-hidden="true" />}
          <span className="app-nav__label">Collapse</span>
        </button>
      </nav>
      <div className="app-shell__content">
        <div className="app-shell__content-inner">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
