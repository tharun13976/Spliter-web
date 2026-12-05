/**
 * Add (AGENT_BUILD_SPEC.md §9.1/§9.2): always asks "Add to" first, remembers the last destination but
 * keeps it visible/changeable, and builds every write from the explicit destination `Space` — never
 * from whatever group happens to be open — so a personal entry can never be misrouted to a group.
 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Txn } from '@/api/spliter-api';
import { FEATURE_FLAGS } from '@/config/featureFlags';
import { clientRegistry, SpliterError } from '@/api/client';
import { canAddTxn } from '@/core/permissions';
import { useSessionStore, type BackendSession } from '@/store/session';
import { useSpacesStore, type Space } from '@/store/spaces';
import { takeAddPrefill, type AddPrefill } from '@/store/addPrefill';
import { ExpenseForm, type ExpenseFormValues } from '@/features/groups/ExpenseForm';
import { useSnapshot } from '@/features/groups/useSnapshot';
import { LedgerEntryForm, type LedgerEntryValues } from '@/features/ledger/LedgerEntryForm';

/** Builds the minimal `Txn`-shaped object the shared forms accept as `initial`, from parsed fields. */
function prefillTxn(p: AddPrefill): Txn {
  return {
    id: '', date: p.date ?? new Date().toISOString().slice(0, 10), item: p.item ?? p.payee ?? '',
    amount: p.amountPaise / 100, amountPaise: p.amountPaise, paidBy: '', splitAmong: [],
    splitType: 'EQUAL', splitValues: {}, kind: 'EXPENSE', entryType: p.entryType,
    paymentMode: 'ONLINE', paymentApp: '', paymentAppName: '', paymentRef: p.paymentRef ?? '', payee: p.payee ?? '',
    entrySource: p.entrySource, verified: false, createdBy: '', edited: false,
  };
}

function spacesFromSessions(sessions: Record<string, BackendSession>): Space[] {
  return Object.values(sessions).flatMap((session) =>
    session.memberships.map((m) => ({
      backendId: session.backendId, groupId: m.groupId, userId: m.userId,
      kind: m.kind, groupName: m.groupName, role: m.role,
    })),
  );
}

export default function AddPage() {
  const sessions = useSessionStore((s) => s.sessions);
  const sessionsHydrated = useSessionStore((s) => s.hydrated);
  const selected = useSpacesStore((s) => s.selected);
  const lastAdd = useSpacesStore((s) => s.lastAdd);
  const setSelected = useSpacesStore((s) => s.setSelected);
  const setLastAdd = useSpacesStore((s) => s.setLastAdd);
  const navigate = useNavigate();

  const spaces = spacesFromSessions(sessions);
  const groupSpaces = spaces.filter((s) => s.kind === 'GROUP');
  const ledgerSpace = spaces.find((s) => s.kind === 'PERSONAL');

  const [destination, setDestination] = useState<Space | null>(null);
  const [prefill, setPrefill] = useState<AddPrefill | null>(null);
  const [prefillRead, setPrefillRead] = useState(false);

  useEffect(() => {
    setPrefill(takeAddPrefill());
    setPrefillRead(true);
  }, []);

  useEffect(() => {
    if (!sessionsHydrated || !prefillRead || destination) return;
    if (prefill?.target) {
      const match = spaces.find((s) => s.backendId === prefill.target!.backendId && s.groupId === prefill.target!.groupId);
      if (match) { setDestination(match); return; }
    }
    const remembered = lastAdd ?? selected;
    if (remembered && spaces.some((s) => s.backendId === remembered.backendId && s.groupId === remembered.groupId)) {
      setDestination(remembered);
      return;
    }
    const choices = [...groupSpaces, ...(FEATURE_FLAGS.personalLedger && ledgerSpace ? [ledgerSpace] : [])];
    if (choices.length === 1) setDestination(choices[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionsHydrated, prefillRead]);

  if (!sessionsHydrated || !prefillRead) return null;

  const sameSpace = (a: Space | null, b: Space) => !!a && a.backendId === b.backendId && a.groupId === b.groupId;
  const destinationChips = (
    <div className="chip-row add-to" role="group" aria-label="Add to">
      <span className="add-to__label">Add to</span>
      {groupSpaces.map((s) => (
        <button key={`${s.backendId}:${s.groupId}`} type="button" className="chip" aria-pressed={sameSpace(destination, s)} onClick={() => setDestination(s)}>{s.groupName}</button>
      ))}
      {FEATURE_FLAGS.personalLedger && ledgerSpace && (
        <button type="button" className="chip" aria-pressed={sameSpace(destination, ledgerSpace)} onClick={() => setDestination(ledgerSpace)}>📒 My ledger</button>
      )}
    </div>
  );

  if (!destination) {
    return (
      <main className="add-empty">
        <h1>Add</h1>
        {groupSpaces.length === 0 && !ledgerSpace && <p>You aren't in any groups yet. {FEATURE_FLAGS.createGroup ? 'Create or join one first.' : 'Join one first.'}</p>}
        <section className="add-empty__card">
          <p className="form-hint">Pick where this entry goes.</p>
          {destinationChips}
          {FEATURE_FLAGS.personalLedger && !ledgerSpace && <p className="form-hint">My Ledger isn't set up yet — set it up to add personal entries.</p>}
        </section>
      </main>
    );
  }

  return (
    <main>
      <h1>Add to {destination.groupName}</h1>
      {destinationChips}
      {destination.kind === 'GROUP' ? (
        <GroupAddForm
          destination={destination}
          initial={prefill ? prefillTxn(prefill) : undefined}
          onSaved={async () => {
            await setSelected(destination);
            await setLastAdd(destination);
            navigate(`/groups/${destination.backendId}/${destination.groupId}/balances`);
          }}
        />
      ) : (
        <LedgerAddForm
          destination={destination}
          initial={prefill ? prefillTxn(prefill) : undefined}
          onSaved={async () => {
            await setLastAdd(destination);
            navigate('/ledger');
          }}
        />
      )}
    </main>
  );
}

function GroupAddForm({ destination, initial, onSaved }: { destination: Space; initial?: Txn; onSaved: () => void }) {
  const { snapshot, client, error: loadError } = useSnapshot(destination.backendId, destination.groupId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!snapshot || !client) return <p>{loadError ?? 'Loading…'}</p>;

  const ctx = { role: snapshot.me.role, isAdmin: snapshot.group.isAdmin, locked: snapshot.group.locked, myUserId: snapshot.me.userId, managersInvite: snapshot.group.managersInvite };
  if (!canAddTxn(ctx)) return <p>This group is locked and you can't add new expenses right now.</p>;
  const prefilled = initial ? { ...initial, paidBy: snapshot.me.userId, splitAmong: snapshot.members.filter((m) => m.role !== 'Sub' && m.status !== 'Declined').map((m) => m.userId) } : undefined;

  async function submit(values: ExpenseFormValues) {
    const similar = snapshot!.transactions.find((t) => t.kind === 'EXPENSE' && t.amountPaise === values.amountPaise && t.date === values.date && t.paidBy === values.paidBy);
    if (similar && !confirm(`A similar expense already exists ("${similar.item}", same amount, date and payer). Add this one anyway?`)) return;
    setBusy(true);
    setError(null);
    try {
      await client!.call('addExpense', {
        groupId: destination.groupId, date: values.date, item: values.item, amount: values.amountPaise / 100,
        paidBy: values.paidBy, splitAmong: values.splitAmong, splitType: values.splitType, splitValues: values.splitValues,
        paymentMode: values.paymentMode, paymentApp: values.paymentApp, paymentAppName: values.paymentAppName,
        paymentRef: values.paymentRef, payee: values.payee,
      });
      onSaved();
    } catch (e) {
      setError(e instanceof SpliterError ? e.message : "Couldn't save that expense");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
    {snapshot.group.locked && <p className="notice" role="status">🔒 This group is locked, but you can still add entries as admin.</p>}
    <ExpenseForm
      members={snapshot.members}
      currentUserId={snapshot.me.userId}
      initial={prefilled}
      busy={busy}
      error={error}
      submitLabel="Save expense"
      onSubmit={submit}
    />
    </>
  );
}

function LedgerAddForm({ destination, initial, onSaved }: { destination: Space; initial?: Txn; onSaved: () => void }) {
  const sessions = useSessionStore((s) => s.sessions);
  const session = sessions[destination.backendId];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(values: LedgerEntryValues) {
    if (!session) return;
    setBusy(true);
    setError(null);
    try {
      const client = clientRegistry.get(destination.backendId, session.scriptUrl, session.sessionToken);
      await client.call('addExpense', {
        groupId: destination.groupId, date: values.date, item: values.item, amount: values.amountPaise / 100,
        paidBy: 'self', splitAmong: ['self'], entryType: values.entryType, category: values.category,
      });
      onSaved();
    } catch (e) {
      setError(e instanceof SpliterError ? e.message : "Couldn't save that entry");
    } finally {
      setBusy(false);
    }
  }

  return <LedgerEntryForm initial={initial} busy={busy} error={error} submitLabel="Save entry" onSubmit={submit} />;
}
