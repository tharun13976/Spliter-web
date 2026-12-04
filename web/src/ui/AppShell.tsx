import type { ReactNode } from 'react';
import { useEffect } from 'react';
import { Navigate, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { FEATURE_FLAGS } from '@/config/featureFlags';
import { useCurrentBackendStore } from '@/store/currentBackend';
import { useSessionStore } from '@/store/session';
import { onSessionEnded } from '@/store/authEvents';
import { exitDemo, isDemoBackend } from '@/features/demo';

type NavItem = {
  to: string;
  label: string;
  icon: ReactNode;
  isAdd?: boolean;
};

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Home', icon: '🏠' },
  { to: '/groups', label: 'Groups', icon: '👥' },
  { to: '/add', label: 'Add', icon: '+', isAdd: true },
  // Ledger nav entry is entirely removed when the flag is off
  // (AGENT_BUILD_SPEC.md §19 Phase 1 shell + docs/FEATURE_FLAGS.md).
  ...(FEATURE_FLAGS.personalLedger
    ? [{ to: '/ledger', label: 'Ledger', icon: '📒' } as NavItem]
    : []),
  { to: '/more', label: 'More', icon: '⋯' },
];

/**
 * Main authenticated shell per AGENT_BUILD_SPEC.md §5.1:
 * - mobile (<=767px): bottom navigation with safe-area padding
 * - desktop/tablet: left rail with the same labels, content column max 720px
 */
export function AppShell() {
  const backendId = useCurrentBackendStore((s) => s.backendId);
  const currentBackendHydrated = useCurrentBackendStore((s) => s.hydrated);
  const sessionHydrated = useSessionStore((s) => s.hydrated);
  const hasSession = useSessionStore((s) => !!(backendId && s.sessions[backendId]));
  const removeSession = useSessionStore((s) => s.remove);
  const setCurrentBackend = useCurrentBackendStore((s) => s.set);
  const navigate = useNavigate();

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
  if (!hasSession) return <Navigate to="/welcome" replace />;

  const demo = isDemoBackend(backendId);

  return (
    <div className="app-shell">
      {demo && (
        <div role="status" className="app-shell__demo-banner">
          <span>Demo mode — nothing here is saved or sent anywhere.</span>
          <button type="button" onClick={async () => { await exitDemo(); navigate('/welcome'); }}>Exit demo</button>
        </div>
      )}
      <nav className="app-nav" aria-label="Primary">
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
                {item.icon}
              </span>
            ) : (
              <span aria-hidden="true">{item.icon}</span>
            )}
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>
      <div className="app-shell__content">
        <div className="app-shell__content-inner">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
