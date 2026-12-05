/**
 * Group Settings tab (AGENT_BUILD_SPEC.md §12.4): settlement cycle, lock, "Managers can invite",
 * sub-member amount preview/editor, close cycle with PIN, transfer admin, and leave group — each
 * gated by `core/permissions.ts`. Admin-while-others-remain gets `ADMIN_TRANSFER_REQUIRED` instead
 * of an accidental leave (§6.5/§12.4).
 */
import { useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { SpliterError } from '@/api/client';
import { formatRupees, parseRupees } from '@/core/money';
import { previewSubshares } from '@/core/subshares';
import {
  canCloseCycle, canLockGroup, canSetSubAmount, canTransferAdmin,
} from '@/core/permissions';
import type { GroupOutletContext } from '@/features/groups/GroupShell';

export default function SettingsTab() {
  const { groupId, snapshot, ctx, client, refresh } = useOutletContext<GroupOutletContext>();
  const navigate = useNavigate();
  const [cycleType, setCycleType] = useState(snapshot.group.cycleType);
  const [settlementDay, setSettlementDay] = useState(String(snapshot.group.settlementDay ?? ''));
  const [managersInvite, setManagersInvite] = useState(snapshot.group.managersInvite);
  const [pin, setPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [transferTo, setTransferTo] = useState('');
  const [closePin, setClosePin] = useState('');
  const [subAmounts, setSubAmounts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key);
    setError(null);
    setNotice(null);
    try { await fn(); await refresh(); } catch (e) { setError(e instanceof SpliterError ? e.message : 'That action failed'); }
    finally { setBusy(null); }
  }

  const subMembers = snapshot.members.filter((m) => m.role === 'Sub');
  const transferTargets = snapshot.members.filter((m) => m.role !== 'Admin' && m.status === 'Active');

  const edits: Record<string, number> = {};
  for (const sub of subMembers) {
    const typed = subAmounts[sub.userId];
    const balance = snapshot.balances.find((b) => b.userId === sub.userId);
    edits[sub.userId] = typed ? (parseRupees(typed) ?? balance?.fixedPaise ?? 0) : (balance?.fixedPaise ?? 0);
  }
  const preview = subMembers.length > 0
    ? previewSubshares(subMembers.map((m) => m.userId), edits, snapshot.transactions.filter((t) => t.kind === 'EXPENSE'))
    : null;

  return (
    <section className="group-panel-stack">
      {error && <p role="alert">{error}</p>}
      {notice && <p>{notice}</p>}

      <section>
      <h2>Settlement cycle</h2>
      <p className="field-row">
        <label htmlFor="cycle-type">Cycle type</label>{' '}
        <select id="cycle-type" value={cycleType} disabled={!ctx.isAdmin} onChange={(e) => setCycleType(e.target.value as 'MONTHLY' | 'TRIP')}>
          <option value="MONTHLY">Monthly</option>
          <option value="TRIP">Trip</option>
        </select>
      </p>
      {cycleType === 'MONTHLY' && (
        <p className="field-row">
          <label htmlFor="settlement-day">Settlement day (1–28)</label>{' '}
          <input id="settlement-day" inputMode="numeric" disabled={!ctx.isAdmin} value={settlementDay} onChange={(e) => setSettlementDay(e.target.value.replace(/\D/g, ''))} style={{ width: '4em' }} />
        </p>
      )}
      {ctx.isAdmin && (
        <button
          type="button"
          disabled={busy === 'settlement'}
          onClick={() => run('settlement', async () => {
            const day = cycleType === 'MONTHLY' ? Number(settlementDay) : undefined;
            if (cycleType === 'MONTHLY' && (!day || day < 1 || day > 28)) throw new SpliterError('Settlement day must be 1–28', 'VALIDATION');
            await client.call('updateSettlement', { groupId, cycleType, settlementDay: day });
          })}
        >
          Save cycle settings
        </button>
      )}
      </section>

      {canLockGroup(ctx) && (
        <section>
          <h2>Locking</h2>
          <button
            type="button"
            disabled={busy === 'lock'}
            onClick={() => run('lock', () => client.call('setLock', { groupId, locked: !snapshot.group.locked }).then(() => {}))}
          >
            {snapshot.group.locked ? 'Unlock group' : 'Lock group'}
          </button>
          <p>
            <label>
              <input
                type="checkbox"
                checked={managersInvite}
                onChange={(e) => { setManagersInvite(e.target.checked); run('managersInvite', () => client.call('setGroupSettings', { groupId, managersInvite: e.target.checked }).then(() => {})); }}
              />
              {' '}Managers can invite and add people
            </label>
          </p>
        </section>
      )}

      {canSetSubAmount(ctx) && subMembers.length > 0 && (
        <section>
          <h2>Sub-member amounts</h2>
          <p>Each Sub pays a fixed amount per cycle; the rest of this cycle's spending is reallocated to regular members in proportion to their normal shares.</p>
          <ul>
            {subMembers.map((m) => {
              const balance = snapshot.balances.find((b) => b.userId === m.userId);
              return (
                <li key={m.userId}>
                  {m.name}: currently {formatRupees(balance?.fixedPaise ?? 0)}
                  {' '}
                  <input
                    aria-label={`New fixed amount for ${m.name}`}
                    inputMode="decimal"
                    placeholder={((balance?.fixedPaise ?? 0) / 100).toFixed(2)}
                    value={subAmounts[m.userId] ?? ''}
                    onChange={(e) => setSubAmounts((prev) => ({ ...prev, [m.userId]: e.target.value }))}
                    style={{ width: '5em' }}
                  />
                  {' '}preview: {formatRupees(preview?.shareByUser[m.userId] ?? 0)}
                  <button
                    type="button"
                    disabled={busy === m.userId || !subAmounts[m.userId]}
                    onClick={() => {
                      const amountPaise = parseRupees(subAmounts[m.userId] ?? '');
                      if (amountPaise == null) { setError('Enter a valid amount'); return; }
                      run(m.userId, () => client.call('setSubAmount', { groupId, targetUserId: m.userId, amountPaise }).then(() => {}));
                    }}
                  >
                    Save
                  </button>
                </li>
              );
            })}
          </ul>
          {preview && (
            <p>
              Preview: total {formatRupees(preview.settlement.totalPaise)}, fixed {formatRupees(preview.settlement.subTotalPaise)},
              {' '}pool for everyone else {formatRupees(preview.settlement.poolPaise)}.
            </p>
          )}
        </section>
      )}

      {canCloseCycle(ctx) && (
        <section>
          <h2>Close cycle</h2>
          <p>Archives this cycle's expenses and starts a new one.</p>
          <label htmlFor="settings-close-pin">Admin PIN</label>{' '}
          <input id="settings-close-pin" inputMode="numeric" value={closePin} onChange={(e) => setClosePin(e.target.value.replace(/\D/g, ''))} />
          <button
            type="button"
            disabled={busy === 'close' || !/^\d{4,8}$/.test(closePin)}
            onClick={() => run('close', async () => { await client.call('closeCycle', { groupId, pin: closePin }); setClosePin(''); })}
          >
            Close cycle now
          </button>
        </section>
      )}

      {canTransferAdmin(ctx) && (
        <section>
          <h2>Transfer admin</h2>
          <p>You become a Manager; the chosen member becomes Admin.</p>
          <label htmlFor="transfer-target">New admin</label>{' '}
          <select id="transfer-target" value={transferTo} onChange={(e) => setTransferTo(e.target.value)}>
            <option value="">Choose a member…</option>
            {transferTargets.map((m) => <option key={m.userId} value={m.userId}>{m.name} ({m.role})</option>)}
          </select>
          <p>
            <label htmlFor="transfer-pin">Current admin PIN</label>{' '}
            <input id="transfer-pin" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} />
          </p>
          <p>
            <label htmlFor="transfer-new-pin">New PIN for the incoming admin (optional)</label>{' '}
            <input id="transfer-new-pin" inputMode="numeric" value={newPin} onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))} />
          </p>
          <button
            type="button"
            disabled={busy === 'transfer' || !transferTo || !pin}
            onClick={() => run('transfer', async () => {
              await client.call('transferAdmin', { groupId, toUserId: transferTo, pin, newPin: newPin || undefined });
              setPin(''); setNewPin(''); setTransferTo('');
            })}
          >
            Transfer admin
          </button>
        </section>
      )}

      <section>
        <h2>Leave group</h2>
        <button
          type="button"
          disabled={busy === 'leave'}
          onClick={() => {
            if (!confirm('Leave this group?')) return;
            run('leave', async () => {
              try {
                await client.call('leaveGroup', { groupId });
                navigate('/groups');
              } catch (e) {
                if (e instanceof SpliterError && e.code === 'ADMIN_TRANSFER_REQUIRED') {
                  setNotice('Transfer the Admin role to someone else before you can leave this group.');
                  return;
                }
                throw e;
              }
            });
          }}
        >
          Leave this group
        </button>
      </section>
    </section>
  );
}
