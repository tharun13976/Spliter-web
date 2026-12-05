import { Link } from 'react-router-dom';
import { FEATURE_FLAGS } from '@/config/featureFlags';
import { formatRupees } from '@/core/money';
import { useHomeData } from '@/features/home/useHomeData';

export default function GroupsPage() {
  const { entries, loading, refresh } = useHomeData();
  const groups = entries.flatMap((e) =>
    (e.result?.groups ?? []).filter((g) => g.kind === 'GROUP').map((g) => ({ ...g, backendId: e.backendId })),
  );

  return (
    <main className="groups-page">
      <h1>Groups</h1>
      <p className="page-actions">
        <button type="button" onClick={refresh} disabled={loading}>{loading ? 'Refreshing…' : 'Refresh'}</button>
        {FEATURE_FLAGS.createGroup && <Link to="/create-group">Create a group</Link>}
      </p>
      {entries.some((e) => e.error) && (
        <p role="alert">Some backends couldn't be refreshed; showing the last saved data for them.</p>
      )}
      {groups.length === 0 ? (
        <p>You aren't in any groups yet.</p>
      ) : (
        <ul className="group-list">
          {groups.map((g) => (
            <li key={`${g.backendId}:${g.groupId}`}>
              <Link className="group-card" to={`/groups/${g.backendId}/${g.groupId}/balances`}>
                <span className="group-card__avatar" aria-hidden="true">{g.name.slice(0, 1).toUpperCase()}</span>
                <span className="group-card__body">
                  <strong className="group-card__name">{g.name}</strong>
                  <span className="group-card__meta">{g.role}{g.locked ? ' · Locked' : ''} · {formatRupees(g.spentPaise)} this cycle</span>
                </span>
                <span className="group-card__balance">
                  <small>Your balance</small>
                  <strong className={g.myBalancePaise < 0 ? 'neg' : g.myBalancePaise > 0 ? 'pos' : ''}>{formatRupees(g.myBalancePaise)}</strong>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
