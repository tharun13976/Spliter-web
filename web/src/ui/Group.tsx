import { useEffect, useState } from 'react';
import type { SpliterClient } from '../api/spliterClient.ts';
import { newRequestId } from '../api/spliterClient.ts';
import { call } from '../api/typed.ts';
import type { Snapshot, Suggestion, Txn } from '../api/spliter-api.d.ts';
import { formatRupees } from '../api/money.ts';
import { webInviteLink, plainInvite } from '../api/invite.ts';
import { cacheKey } from '../store.ts';
import { navigate, Link, useRoute } from '../router.tsx';
import { Dashboard, SettlementCard } from './Dashboard.tsx';
import { HelpTip, Notice, RefreshButton, Spinner, errMsg, today, useLoad } from './common.tsx';
import { ExpenseForm } from './ExpenseForm.tsx';
import { PaymentsTab } from './Payments.tsx';
import { AddPeopleSection, InviteSection, MembersSection } from './People.tsx';
import { can } from '../core/permissions.ts';

type Tab = 'balances' | 'expenses' | 'add' | 'payments' | 'group';
const TABS: Tab[] = ['balances', 'expenses', 'add', 'payments', 'group'];

async function shareText(text: string) {
  if (typeof navigator.share === 'function') { try { await navigator.share({ text }); return 'shared'; } catch { return null; } }
  try { await navigator.clipboard.writeText(text); return 'copied'; } catch { return null; }
}

export function GroupPage({ client, groupId, url }: { client: SpliterClient; groupId: string; url: string }) {
  const { search } = useRoute();
  const params = new URLSearchParams(search);
  const payer = params.get('payer');
  const urlTab = params.get('tab') as Tab | null;
  const fromUrl: Tab = urlTab && TABS.includes(urlTab) ? urlTab : 'balances';
  const [tab, setTab] = useState<Tab>(fromUrl);
  // Back/forward and dashboard links (?tab=expenses&payer=…) change the tab
  useEffect(() => { setTab(fromUrl); }, [fromUrl, payer]);
  const [editing, setEditing] = useState<Txn | null>(null);
  const { data: snap, error, loading, offline, updatedAt, reload } = useLoad<Snapshot>(cacheKey.group(groupId), () => call(client, 'snapshot', { groupId }), [client, groupId]);

  if (!snap) return <section className="card">{error ? <Notice kind="error">{error}</Notice> : <Spinner />}<Link to="/">Back to groups</Link></section>;
  const nameOf = (id: string) => snap.members.find(m => m.userId === id)?.name ?? id;
  const done = () => { setEditing(null); setTab('expenses'); reload(); };

  return (
    <>
      <header className="row between">
        <h1>{snap.group.name}{snap.group.locked && ' 🔒'}</h1>
        <Link to="/">All groups</Link>
      </header>
      {offline && <Notice kind="warn">You're offline. Showing the last saved data; changes need a connection.</Notice>}
      {error && <Notice kind="error">{error}</Notice>}
      <RefreshButton onRefresh={reload} loading={loading} updatedAt={updatedAt} />

      <nav className="tabs" role="tablist">
        {TABS.map(t => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => { setTab(t); setEditing(null); if (search) navigate(`/group/${encodeURIComponent(groupId)}`, true); }}>
            {t === 'add' ? 'Add' : t[0].toUpperCase() + t.slice(1)}
          </button>
        ))}
      </nav>

      {tab === 'balances' && <Dashboard snap={snap} />}
      {tab === 'balances' && <Balances client={client} snap={snap} onChanged={reload} />}
      {tab === 'expenses' && (
        editing
          ? <ExpenseForm client={client} snapshot={snap} editing={editing} onSaved={done} />
          : <Expenses client={client} snap={snap} nameOf={nameOf} onEdit={setEditing} onChanged={reload} payer={payer} />
      )}
      {tab === 'add' && (snap.group.locked && !can(snap.me.role, 'addWhenLocked')
        ? <Notice kind="warn">The admin locked this group, so nothing can be added right now.</Notice>
        : <ExpenseForm client={client} snapshot={snap} onSaved={done} />)}
      {tab === 'payments' && (snap.group.kind === 'PERSONAL'
        ? <Notice>Payments are for groups. Use Personal money for your own entries.</Notice>
        : <PaymentsTab client={client} snap={snap} onChanged={reload} />)}
      {tab === 'group' && <Manage client={client} snap={snap} url={url} onChanged={reload} />}
    </>
  );
}

function Balances({ client, snap, onChanged }: { client: SpliterClient; snap: Snapshot; onChanged: () => void }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const markPaid = async (s: Suggestion) => {
    const label = `${s.from} → ${s.to} ${formatRupees(s.paise)}`;
    if (!confirm(`Record that ${label} was paid?`)) return;
    setBusy(label); setError(null);
    try {
      await call(client, 'recordPayment', { groupId: snap.group.groupId, from: s.fromId, to: s.toId, amount: s.paise / 100, date: today(), requestId: newRequestId() });
      onChanged();
    } catch (e) { setError(errMsg(e)); } finally { setBusy(null); }
  };
  const remind = async (s: Suggestion) => {
    const r = await shareText(`Hi ${s.from}, a reminder from Spliter (${snap.group.name}): you owe ${s.to} ${formatRupees(s.paise)}.`);
    setMsg(r === 'copied' ? 'Reminder copied to the clipboard' : null);
  };

  return (
    <>
      <section className="card">
        <h2>Balances</h2>
        <ul className="plain">
          {snap.balances.map(b => (
            <li key={b.userId} className="row between">
              <span>{b.name}</span>
              <span className={b.balancePaise > 0 ? 'good' : b.balancePaise < 0 ? 'bad' : 'muted'}>
                {b.balancePaise === 0 ? 'settled' : `${b.balancePaise > 0 ? 'gets' : 'owes'} ${formatRupees(b.balancePaise)}`}
              </span>
            </li>
          ))}
        </ul>
      </section>
      <section className="card">
        <h2>Suggested payments</h2>
        {snap.suggestions.length === 0 && <p className="muted">Everyone is settled.</p>}
        {error && <Notice kind="error">{error}</Notice>}
        {msg && <Notice>{msg}</Notice>}
        <ul className="plain">
          {snap.suggestions.map(s => (
            <li key={s.fromId + s.toId}>
              <div>{s.from} pays {s.to} <strong>{formatRupees(s.paise)}</strong></div>
              <div className="row">
                {(s.fromId === snap.me.userId || s.toId === snap.me.userId) && <button type="button" className="secondary" disabled={busy !== null} onClick={() => markPaid(s)}>Mark as paid</button>}
                <button type="button" className="secondary" onClick={() => remind(s)}>Remind</button>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function Expenses({ client, snap, nameOf, onEdit, onChanged, payer }: { client: SpliterClient; snap: Snapshot; nameOf: (id: string) => string; onEdit: (t: Txn) => void; onChanged: () => void; payer: string | null }) {
  const [q, setQ] = useState('');
  const [mine, setMine] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rows = [...snap.transactions]
    .filter(t => (!payer || t.paidBy === payer) && (!q || (t.item + ' ' + t.payee).toLowerCase().includes(q.toLowerCase())) && (!mine || t.paidBy === snap.me.userId || t.splitAmong.includes(snap.me.userId)))
    .sort((a, b) => b.date.localeCompare(a.date));

  const del = async (t: Txn) => {
    if (!confirm(`Delete "${t.item}"?`)) return;
    setError(null);
    try { await call(client, 'deleteExpense', { groupId: snap.group.groupId, transactionId: t.id, requestId: newRequestId() }); onChanged(); } catch (e) { setError(errMsg(e)); }
  };

  return (
    <section className="card">
      <h2>Expenses</h2>
      {payer && (
        <p><span className="chip">Paid by {nameOf(payer)} <button type="button" className="link" aria-label="Remove filter" onClick={() => navigate(`/group/${encodeURIComponent(snap.group.groupId)}?tab=expenses`, true)}>✕</button></span></p>
      )}
      <input type="search" placeholder="Search" aria-label="Search expenses" value={q} onChange={e => setQ(e.target.value)} />
      <label className="check"><input type="checkbox" checked={mine} onChange={e => setMine(e.target.checked)} /> Only mine</label>
      {error && <Notice kind="error">{error}</Notice>}
      {rows.length === 0 && <p className="muted">Nothing here yet.</p>}
      <ul className="plain">
        {rows.map(t => (
          <li key={t.id}>
            <div className="row between">
              <strong>{t.kind === 'PAYMENT' ? `${nameOf(t.paidBy)} paid ${nameOf(t.splitAmong[0])}` : t.item}</strong>
              <span>{formatRupees(t.amountPaise)}</span>
            </div>
            <div className="muted small">{t.date}{t.kind === 'EXPENSE' && ` · paid by ${nameOf(t.paidBy)} · ${t.splitAmong.length} people`}{t.edited && ' · edited'}</div>
            {((t.createdBy === snap.me.userId || t.paidBy === snap.me.userId) ? can(snap.me.role, 'editOwn') : can(snap.me.role, 'editAny')) && (!snap.group.locked || can(snap.me.role, 'addWhenLocked')) && (
              <div className="row">
                {t.kind === 'EXPENSE' && <button type="button" className="secondary" onClick={() => onEdit(t)}>Edit</button>}
                <button type="button" className="secondary danger" onClick={() => del(t)}>Delete</button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Manage({ client, snap, url, onChanged }: { client: SpliterClient; snap: Snapshot; url: string; onChanged: () => void }) {
  const g = snap.group;
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [pin, setPin] = useState('');
  const [cycleType, setCycleType] = useState(g.cycleType);
  const [day, setDay] = useState(String(g.settlementDay ?? 1));

  const guard = async (fn: () => Promise<void>) => { setError(null); setMsg(null); try { await fn(); onChanged(); } catch (e) { setError(errMsg(e)); } };
  const host = location.host;
  const invite = webInviteLink(host, url, g.inviteCode);

  return (
    <>
      {error && <Notice kind="error">{error}</Notice>}
      {msg && <Notice>{msg}</Notice>}
      <InviteSection client={client} snap={snap} url={url} />
      <AddPeopleSection client={client} snap={snap} />
      <MembersSection client={client} snap={snap} onChanged={onChanged} />

      {g.isAdmin && (
        <section className="card">
          <h2>Admin</h2>
          <label className="check"><input type="checkbox" checked={g.locked} onChange={e => guard(async () => { await call(client, 'setLock', { groupId: g.groupId, locked: e.target.checked }); })} /> Lock adding, editing and deleting</label>
          <fieldset>
            <legend>Settlement</legend>
            <select value={cycleType} onChange={e => setCycleType(e.target.value as 'MONTHLY' | 'TRIP')} aria-label="Settlement type">
              <option value="MONTHLY">Monthly</option>
              <option value="TRIP">Trip (settle when it ends)</option>
            </select>
            {cycleType === 'MONTHLY' && <label>Day of month (1-28)<input inputMode="numeric" value={day} onChange={e => setDay(e.target.value)} /></label>}
            <button type="button" className="secondary" onClick={() => guard(async () => {
              const d = Number(day);
              await call(client, 'updateSettlement', { groupId: g.groupId, cycleType, ...(cycleType === 'MONTHLY' ? { settlementDay: d } : {}) });
              setMsg('Settlement saved');
            })}>Save settlement</button>
          </fieldset>
          <SettlementCard client={client} snap={snap} onChanged={onChanged} />
          <fieldset>
            <legend>Close this cycle</legend>
            <p className="muted small">Archives the current expenses and starts a new cycle. Needs the admin PIN.</p>
            <input type="password" inputMode="numeric" autoComplete="off" placeholder="Admin PIN" aria-label="Admin PIN" value={pin} onChange={e => setPin(e.target.value)} />
            <button type="button" className="secondary danger" disabled={!/^\d{4,8}$/.test(pin)} onClick={() => { if (confirm('Close the cycle? This archives all current expenses.')) guard(async () => { await call(client, 'closeCycle', { groupId: g.groupId, pin }); setPin(''); setMsg('Cycle closed'); }); }}>Close cycle</button>
          </fieldset>
        </section>
      )}

      <section className="card">
        <button type="button" className="secondary danger" onClick={() => { if (confirm(`Leave "${g.name}"?`)) guard(async () => { await call(client, 'leaveGroup', { groupId: g.groupId }); navigate('/'); }); }}>Leave group</button>
      </section>
    </>
  );
}
