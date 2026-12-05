/**
 * Group tab layout (AGENT_BUILD_SPEC.md §8): one `snapshot` fetch shared by the Balances and Expenses
 * tabs below it, a header with the admin lock toggle, and an "Updated X ago" caption on refreshed data.
 */
import { useState } from 'react';
import { NavLink, Outlet, useNavigate, useParams } from 'react-router-dom';
import { SpliterError } from '@/api/client';
import { canLockGroup, type PermissionContext } from '@/core/permissions';
import { useSnapshot } from './useSnapshot';

export interface GroupOutletContext {
  backendId: string;
  groupId: string;
  snapshot: NonNullable<ReturnType<typeof useSnapshot>['snapshot']>;
  ctx: PermissionContext;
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

export default function GroupShell() {
  const { backendId = '', groupId = '' } = useParams();
  const { snapshot, updatedAt, error, loading, refresh, client } = useSnapshot(backendId, groupId);
  const navigate = useNavigate();
  const [lockBusy, setLockBusy] = useState(false);
  const [lockError, setLockError] = useState<string | null>(null);

  if (!snapshot) {
    return (
      <main>
        <p>{loading ? 'Loading…' : error ?? 'No data yet.'}</p>
        {error && <button type="button" onClick={refresh}>Retry</button>}
      </main>
    );
  }

  const ctx: PermissionContext = {
    role: snapshot.me.role, isAdmin: snapshot.group.isAdmin, locked: snapshot.group.locked,
    myUserId: snapshot.me.userId, managersInvite: snapshot.group.managersInvite,
  };

  async function toggleLock() {
    if (!client) return;
    setLockBusy(true);
    setLockError(null);
    try {
      await client.call('setLock', { groupId, locked: !snapshot!.group.locked });
      await refresh();
    } catch (e) {
      setLockError(e instanceof SpliterError ? e.message : "Couldn't change the lock");
    } finally {
      setLockBusy(false);
    }
  }

  return (
    <main className="group-shell">
      <header className="group-header">
        <button type="button" className="button button--quiet button--small" onClick={() => navigate('/groups')} aria-label="Back to groups">← Groups</button>
        <h1>{snapshot.group.name}</h1>
        <p>
          {snapshot.me.role}
          {snapshot.group.locked && ' · Locked'}
          {' · '}
          {updatedCaption(updatedAt)}
        </p>
        <div className="group-header__actions">
        {canLockGroup(ctx) && (
          <p>
            <button type="button" disabled={lockBusy} onClick={toggleLock}>
              {snapshot.group.locked ? 'Unlock group' : 'Lock group'}
            </button>
          </p>
        )}
        <button type="button" className="button button--quiet button--small" disabled={loading} onClick={refresh}>{loading ? 'Refreshing…' : 'Refresh'}</button>
        </div>
        {lockError && <p role="alert">{lockError}</p>}
        {error && <p role="alert">{error} <button type="button" onClick={refresh}>Retry</button></p>}
      </header>
      <nav className="group-tabs" aria-label="Group">
        <NavLink to="balances" end>Balances</NavLink>
        <NavLink to="expenses">Expenses</NavLink>
        <NavLink to="payments">Payments</NavLink>
        <NavLink to="members">Members</NavLink>
        <NavLink to="settings">Settings</NavLink>
      </nav>
      <Outlet context={{ backendId, groupId, snapshot, ctx, client: client!, refresh } satisfies GroupOutletContext} />
    </main>
  );
}
