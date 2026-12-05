/**
 * Bills planner (AGENT_BUILD_SPEC.md §11.3): Due soon / Later / Paused / History views, quick-add,
 * mark paid (two-step, never duplicated), skip, pause/resume, delete, edit, and `.ics` export.
 * Gated by `FEATURE_FLAGS.personalLedger` at the route level (Bills' "My ledger" destination option).
 */
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { clientRegistry, newRequestId, SpliterError } from '@/api/client';
import { formatRupees } from '@/core/money';
import { billView, nextDue, anchorFor } from '@/core/bills';
import { downloadIcs } from '@/core/ics';
import { useSessionStore } from '@/store/session';
import { emitSessionEnded } from '@/store/authEvents';
import { addPendingBillPaid, removePendingBillPaid } from '@/store/billOutbox';
import { useCurrentBackendStore } from '@/store/currentBackend';
import { isDemoBackend } from '@/features/demo';
import { useBills, type BillEntry } from './useBills';
import { BillForm, type BillFormValues } from './BillForm';

type Tab = 'DUE_SOON' | 'LATER' | 'PAUSED' | 'HISTORY';

const todayIso = () => new Date().toISOString().slice(0, 10);

export default function BillsPage() {
  const sessions = useSessionStore((s) => s.sessions);
  const currentBackendId = useCurrentBackendStore((s) => s.backendId);
  const demoMode = isDemoBackend(currentBackendId);
  const { bills, payments, errors, loading, refresh } = useBills();
  const [tab, setTab] = useState<Tab>('DUE_SOON');
  const [pickingBackend, setPickingBackend] = useState(false);
  const [addingFor, setAddingFor] = useState<string | null>(null); // backendId
  const [editing, setEditing] = useState<BillEntry | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const navigate = useNavigate();

  const backendList = Object.values(sessions);

  function spaceLabel(groupId: string): string {
    for (const s of backendList) {
      const m = s.memberships.find((x) => x.groupId === groupId);
      if (m) return m.kind === 'PERSONAL' ? 'My Ledger' : m.groupName;
    }
    return groupId;
  }

  function findSpace(groupId: string): { backendId: string; kind: 'GROUP' | 'PERSONAL'; userId: string } | null {
    for (const s of backendList) {
      const m = s.memberships.find((x) => x.groupId === groupId);
      if (m) return { backendId: s.backendId, kind: m.kind, userId: m.userId };
    }
    return null;
  }

  const grouped = useMemo(() => {
    const out: Record<Tab, BillEntry[]> = { DUE_SOON: [], LATER: [], PAUSED: [], HISTORY: [] };
    for (const b of bills) out[billView(b)].push(b);
    (['DUE_SOON', 'LATER'] as const).forEach((k) => out[k].sort((a, b2) => a.dueDate.localeCompare(b2.dueDate)));
    return out;
  }, [bills]);

  async function saveNew(backendId: string, values: BillFormValues) {
    const session = sessions[backendId];
    if (!session) return;
    setBusyId('new');
    setActionError(null);
    try {
      const client = clientRegistry.get(backendId, session.scriptUrl, session.sessionToken, { onSessionEnded: () => emitSessionEnded(backendId) });
      const remindMinutes = toMinutes(values.remindTime);
      await client.call('saveBill', {
        name: values.name, category: values.category, amountPaise: values.amountPaise, amountVaries: values.amountVaries,
        repeat: values.repeat, interval: values.interval, dueDate: values.dueDate, remindMinutes,
        remindBeforeDays: values.remindBeforeDays, defaultSpace: values.defaultSpace, notes: values.notes, active: true,
      });
      setAddingFor(null);
      await refresh();
    } catch (e) {
      setActionError(e instanceof SpliterError ? e.message : "Couldn't save that bill");
    } finally {
      setBusyId(null);
    }
  }

  async function saveEdit(bill: BillEntry, values: BillFormValues) {
    const session = sessions[bill.backendId];
    if (!session) return;
    setBusyId(bill.billId);
    setActionError(null);
    try {
      const client = clientRegistry.get(bill.backendId, session.scriptUrl, session.sessionToken, { onSessionEnded: () => emitSessionEnded(bill.backendId) });
      const remindMinutes = toMinutes(values.remindTime);
      await client.call('saveBill', {
        billId: bill.billId, name: values.name, category: values.category, amountPaise: values.amountPaise,
        amountVaries: values.amountVaries, repeat: values.repeat, interval: values.interval, dueDate: values.dueDate,
        remindMinutes, remindBeforeDays: values.remindBeforeDays, defaultSpace: values.defaultSpace,
        notes: values.notes, active: values.active,
      });
      setEditing(null);
      await refresh();
    } catch (e) {
      setActionError(e instanceof SpliterError ? e.message : "Couldn't save that change");
    } finally {
      setBusyId(null);
    }
  }

  async function togglePause(bill: BillEntry) {
    await saveEdit(bill, {
      name: bill.name, category: bill.category, amountVaries: bill.amountVaries,
      amountPaise: bill.amountVaries ? undefined : bill.amountPaise, dueDate: bill.dueDate, repeat: bill.repeat,
      interval: bill.interval, remindTime: bill.remindTime, remindBeforeDays: bill.remindBeforeDays,
      defaultSpace: bill.defaultSpace, notes: bill.notes, active: !bill.active,
    });
  }

  async function remove(bill: BillEntry) {
    if (!confirm(`Delete "${bill.name}"? This cannot be undone.`)) return;
    const session = sessions[bill.backendId];
    if (!session) return;
    setBusyId(bill.billId);
    setActionError(null);
    try {
      const client = clientRegistry.get(bill.backendId, session.scriptUrl, session.sessionToken, { onSessionEnded: () => emitSessionEnded(bill.backendId) });
      await client.call('deleteBill', { billId: bill.billId });
      await refresh();
    } catch (e) {
      setActionError(e instanceof SpliterError ? e.message : "Couldn't delete that bill");
    } finally {
      setBusyId(null);
    }
  }

  async function skip(bill: BillEntry) {
    const session = sessions[bill.backendId];
    if (!session) return;
    setBusyId(bill.billId);
    setActionError(null);
    try {
      const client = clientRegistry.get(bill.backendId, session.scriptUrl, session.sessionToken, { onSessionEnded: () => emitSessionEnded(bill.backendId) });
      await client.call('skipBill', { billId: bill.billId, dueDate: bill.dueDate });
      await refresh();
    } catch (e) {
      setActionError(e instanceof SpliterError ? e.message : "Couldn't skip that bill");
    } finally {
      setBusyId(null);
    }
  }

  async function markPaid(bill: BillEntry) {
    let amountPaise = bill.amountPaise;
    if (bill.amountVaries) {
      const raw = window.prompt(`Amount paid for "${bill.name}" (rupees)`, amountPaise ? String(amountPaise / 100) : '');
      if (raw === null) return;
      const n = Math.round(Number(raw) * 100);
      if (!Number.isFinite(n) || n <= 0) { setActionError('Enter a valid amount'); return; }
      amountPaise = n;
    }
    const space = findSpace(bill.defaultSpace);
    if (!space) { setActionError("Couldn't find the destination for this bill. Edit it and choose again."); return; }

    setBusyId(bill.billId);
    setActionError(null);
    const billSession = sessions[bill.backendId];
    try {
      if (space.kind === 'PERSONAL' && space.backendId === bill.backendId) {
        // Same sheet as the bill: the backend can create the expense and advance the bill atomically.
        const client = clientRegistry.get(bill.backendId, billSession!.scriptUrl, billSession!.sessionToken, { onSessionEnded: () => emitSessionEnded(bill.backendId) });
        await client.call('markBillPaid', { billId: bill.billId, dueDate: bill.dueDate, amountPaise, spaceKind: 'PERSONAL', groupId: bill.defaultSpace, paidOn: todayIso() });
      } else {
        // A different sheet: create the expense there first, remember the pending link, then tell the bill.
        const destSession = sessions[space.backendId];
        if (!destSession) { setActionError('Sign in to that destination first.'); setBusyId(null); return; }
        const destClient = clientRegistry.get(space.backendId, destSession.scriptUrl, destSession.sessionToken, { onSessionEnded: () => emitSessionEnded(space.backendId) });
        const requestId = newRequestId();
        const paidBy = space.kind === 'PERSONAL' ? 'self' : space.userId;
        const splitAmong = space.kind === 'PERSONAL' ? ['self'] : [space.userId];
        const { transactionId } = await destClient.call('addExpense', {
          groupId: bill.defaultSpace, date: todayIso(), item: bill.name, amount: (amountPaise ?? 0) / 100,
          paidBy, splitAmong, category: bill.category, entrySource: 'MANUAL_ENTRY', requestId,
        });
        await addPendingBillPaid({
          id: requestId, backendId: bill.backendId, groupId: bill.defaultSpace, billId: bill.billId,
          dueDate: bill.dueDate, amountPaise, spaceKind: space.kind, txnId: transactionId, createdAt: Date.now(),
        });
        const billClient = clientRegistry.get(bill.backendId, billSession!.scriptUrl, billSession!.sessionToken, { onSessionEnded: () => emitSessionEnded(bill.backendId) });
        await billClient.call('markBillPaid', { billId: bill.billId, dueDate: bill.dueDate, amountPaise, spaceKind: space.kind, groupId: bill.defaultSpace, txnId: transactionId, paidOn: todayIso() });
        await removePendingBillPaid(requestId);
      }
      await refresh();
    } catch (e) {
      setActionError(e instanceof SpliterError ? e.message : "Couldn't mark that bill paid");
    } finally {
      setBusyId(null);
    }
  }

  function exportOne(bill: BillEntry) {
    if (demoMode) return;
    downloadIcs(bill.name || 'bill', [{
      billId: bill.billId, name: bill.name, notes: bill.notes, dueDate: bill.dueDate,
      repeat: bill.repeat, interval: bill.interval, remindBeforeDays: bill.remindBeforeDays,
    }]);
  }
  function exportAll() {
    if (demoMode) return;
    const active = bills.filter((b) => b.active);
    downloadIcs('spliter-bills', active.map((b) => ({
      billId: b.billId, name: b.name, notes: b.notes, dueDate: b.dueDate,
      repeat: b.repeat, interval: b.interval, remindBeforeDays: b.remindBeforeDays,
    })));
  }

  if (addingFor) {
    const session = sessions[addingFor];
    const spaces = (session?.memberships ?? []).map((m) => ({ groupId: m.groupId, label: m.kind === 'PERSONAL' ? 'My Ledger' : m.groupName }));
    return (
      <main className="settings-page settings-page--flow">
        <h1>Add bill</h1>
        <BillForm spaces={spaces} busy={busyId === 'new'} error={actionError} submitLabel="Save bill" onSubmit={(v) => saveNew(addingFor, v)} onCancel={() => setAddingFor(null)} />
      </main>
    );
  }

  if (editing) {
    const session = sessions[editing.backendId];
    const spaces = (session?.memberships ?? []).map((m) => ({ groupId: m.groupId, label: m.kind === 'PERSONAL' ? 'My Ledger' : m.groupName }));
    return (
      <main className="settings-page settings-page--flow">
        <h1>Edit bill</h1>
        <BillForm initial={editing} spaces={spaces} busy={busyId === editing.billId} error={actionError} submitLabel="Save changes" onSubmit={(v) => saveEdit(editing, v)} onCancel={() => setEditing(null)} />
      </main>
    );
  }

  if (pickingBackend) {
    return (
      <main className="settings-page settings-page--flow">
        <h1>Add bill to</h1>
        <ul>
          {backendList.map((s) => (
            <li key={s.backendId}><button type="button" onClick={() => { setPickingBackend(false); setAddingFor(s.backendId); }}>{s.account.displayName || s.email}</button></li>
          ))}
        </ul>
        <button type="button" onClick={() => setPickingBackend(false)}>Cancel</button>
      </main>
    );
  }

  return (
    <main className="settings-page settings-page--flow">
      <h1>Bills</h1>
      <p>
        <button type="button" onClick={refresh} disabled={loading}>{loading ? 'Refreshing…' : 'Refresh'}</button>{' '}
        <button type="button" onClick={() => (backendList.length === 1 ? setAddingFor(backendList[0].backendId) : setPickingBackend(true))} disabled={backendList.length === 0}>Add bill</button>{' '}
        {!demoMode && <button type="button" onClick={exportAll} disabled={bills.length === 0}>Export all to calendar</button>}{' '}
        <button type="button" onClick={() => navigate('/more')}>Back to More</button>
      </p>

      {Object.values(errors).map((msg, i) => <p role="alert" key={i}>{msg}</p>)}
      {actionError && <p role="alert">{actionError}</p>}

      <nav>
        {(['DUE_SOON', 'LATER', 'PAUSED', 'HISTORY'] as Tab[]).map((t) => (
          <button key={t} type="button" aria-current={tab === t} onClick={() => setTab(t)}>
            {t === 'DUE_SOON' ? 'Due soon' : t[0] + t.slice(1).toLowerCase()}
          </button>
        ))}
      </nav>

      {tab === 'HISTORY' ? (
        <ul>
          {payments.length === 0 && <li>No bill payments yet.</li>}
          {payments.sort((a, b) => b.paidAt.localeCompare(a.paidAt)).map((p) => (
            <li key={p.paymentId}>{p.paidAt} — {p.status === 'PAID' ? formatRupees(p.amountPaise) : 'Skipped'} ({spaceLabel(p.spaceGroupId)})</li>
          ))}
        </ul>
      ) : (
        <ul>
          {grouped[tab].length === 0 && <li>Nothing here.</li>}
          {grouped[tab].map((b) => {
            const predicted = nextDue(b.repeat, b.interval, b.dueDate, b.anchor || anchorFor(b.repeat, b.dueDate));
            return (
              <li key={`${b.backendId}:${b.billId}`}>
                <strong>{b.name}</strong> — {b.category} — {b.amountVaries ? 'varies' : formatRupees(b.amountPaise)} — due {b.dueDate}
                {' '}({spaceLabel(b.defaultSpace)})
                {b.repeat !== 'NONE' && predicted && <> · next after that {predicted}</>}
                <div>
                  {tab !== 'PAUSED' && <button type="button" disabled={busyId === b.billId} onClick={() => markPaid(b)}>Mark paid</button>}
                  {tab !== 'PAUSED' && <button type="button" disabled={busyId === b.billId} onClick={() => skip(b)}>Skip</button>}
                  <button type="button" onClick={() => setEditing(b)}>Edit</button>
                  <button type="button" disabled={busyId === b.billId} onClick={() => togglePause(b)}>{b.active ? 'Pause' : 'Resume'}</button>
                  {!demoMode && <button type="button" onClick={() => exportOne(b)}>Export</button>}
                  <button type="button" disabled={busyId === b.billId} onClick={() => remove(b)}>Delete</button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}
