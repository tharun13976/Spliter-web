/**
 * Ledger tab layout (AGENT_BUILD_SPEC.md §11.2): one `snapshot` fetch (same call as a group's, since a
 * PERSONAL space is just a one-member group) shared by Overview/Entries/Budgets.
 */
import { NavLink, Outlet, useNavigate, useParams } from 'react-router-dom';
import { LEDGER } from '@/core/categories';
import { useSnapshot } from '@/features/groups/useSnapshot';

export interface LedgerOutletContext {
  backendId: string;
  groupId: string;
  snapshot: NonNullable<ReturnType<typeof useSnapshot>['snapshot']>;
  client: NonNullable<ReturnType<typeof useSnapshot>['client']>;
  refresh: () => Promise<void>;
}

function updatedCaption(updatedAt: number | null): string {
  if (!updatedAt) return '';
  const seconds = Math.round((Date.now() - updatedAt) / 1000);
  if (seconds < 5) return 'Updated just now';
  if (seconds < 60) return `Updated ${seconds}s ago`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `Updated ${minutes}m ago`;
  return `Updated ${Math.round(minutes / 60)}h ago`;
}

export default function LedgerShell() {
  const { backendId = '', groupId = '' } = useParams();
  const { snapshot, updatedAt, error, loading, refresh, client } = useSnapshot(backendId, groupId);
  const navigate = useNavigate();

  if (!snapshot) {
    return (
      <main>
        <p>{loading ? 'Loading…' : error ?? 'No data yet.'}</p>
        {error && <button type="button" onClick={refresh}>Retry</button>}
      </main>
    );
  }

  return (
    <main>
      <header>
        <button type="button" onClick={() => navigate('/')} aria-label="Back to Home">← Home</button>
        <h1>{LEDGER}</h1>
        <p>{updatedCaption(updatedAt)}</p>
        {error && <p role="alert">{error} <button type="button" onClick={refresh}>Retry</button></p>}
      </header>
      <nav aria-label="Ledger">
        <NavLink to="" end>Overview</NavLink>{' · '}
        <NavLink to="entries">Entries</NavLink>{' · '}
        <NavLink to="budgets">Budgets</NavLink>
      </nav>
      <Outlet context={{ backendId, groupId, snapshot, client: client!, refresh } satisfies LedgerOutletContext} />
    </main>
  );
}
