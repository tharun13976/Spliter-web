import { useMemo, useState, type FormEvent } from 'react';
import type { SpliterClient } from '../api/spliterClient.ts';
import { newRequestId } from '../api/spliterClient.ts';
import { call, callIn } from '../api/typed.ts';
import type { HomeResult, Snapshot } from '../api/spliter-api.d.ts';
import { formatRupees, parseRupees } from '../api/money.ts';
import { Link } from '../router.tsx';
import { cacheKey } from '../store.ts';
import { HelpTip, Notice, RefreshButton, Spinner, errMsg, today, useLoad } from './common.tsx';
import { expenseCategories, incomeCategories } from '../core/categories.ts';
import { budgetUse, monthOf, shiftMonth, summarize, trend, isIncome } from '../core/personal.ts';

import { BillsTab } from './Bills.tsx';

type Tab = 'overview' | 'entries' | 'budgets' | 'bills';

const monthLabel = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

export function PersonalPage({ client }: { client: SpliterClient }) {
  const home = useLoad<HomeResult>(cacheKey.home, () => call(client, 'home'), [client]);
  const space = home.data?.groups.find(g => g.kind === 'PERSONAL');
  const gid = space?.groupId ?? '';
  const snapKey = gid ? cacheKey.group(gid) : null;
  const snap = useLoad<Snapshot | null>(snapKey, async () => (gid ? call(client, 'snapshot', { groupId: gid }) : null), [client, gid]);
  const budgets = useLoad<{ category: string; monthlyPaise: number }[] | null>(null, async () => (gid ? callIn(client, gid, 'listBudgets') : null), [client, gid]);
  const [tab, setTab] = useState<Tab>('overview');
  const [month, setMonth] = useState(() => today().slice(0, 7));

  const reloadAll = () => { home.reload(); snap.reload(); budgets.reload(); };

  if (!home.data) return <section className="card">{home.error ? <Notice kind="error">{home.error}</Notice> : <Spinner />}</section>;
  if (!space) {
    return (
      <section className="card">
        <h2>Personal money <HelpTip topic="personalSpace" /></h2>
        <p>You don't have a personal space on this sheet yet.</p>
        <p className="muted small">Personal money lives in a Google Sheet you choose, separate from any group. Create it in the Android app (More → Personal money) and sign in here with the same username and password. Setting it up from the web isn't available yet.</p>
        <Link to="/">Back to Home</Link>
      </section>
    );
  }

  const s = snap.data;
  return (
    <>
      <header className="row between"><h1>Personal money</h1><RefreshButton onRefresh={reloadAll} loading={snap.loading || home.loading} updatedAt={snap.updatedAt} /></header>
      {snap.offline && <Notice kind="warn">You're offline. Showing the last saved data.</Notice>}
      {(snap.error || budgets.error) && <Notice kind="error">{snap.error ?? budgets.error}</Notice>}
      <nav className="row" aria-label="Personal sections">
        {(['overview', 'entries', 'budgets', 'bills'] as Tab[]).map(t => (
          <button key={t} type="button" className={tab === t ? '' : 'secondary'} aria-pressed={tab === t} onClick={() => setTab(t)}>{t[0].toUpperCase() + t.slice(1)}</button>
        ))}
      </nav>
      {!s ? <Spinner /> : (
        <>
          {(tab === 'overview' || tab === 'entries') && (
            <div className="row between">
              <button type="button" className="secondary" aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
              <strong>{monthLabel(month)}</strong>
              <button type="button" className="secondary" aria-label="Next month" onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
            </div>
          )}
          {tab === 'overview' && <Overview snap={s} month={month} budgets={budgets.data ?? []} />}
          {tab === 'entries' && <Entries client={client} gid={gid} snap={s} month={month} onChanged={snap.reload} />}
          {tab === 'bills' && <BillsTab client={client} gid={gid} />}
          {tab === 'budgets' && <Budgets client={client} gid={gid} snap={s} month={month} budgets={budgets.data ?? []} onSaved={budgets.reload} />}
        </>
      )}
    </>
  );
}

function Overview({ snap, month, budgets }: { snap: Snapshot; month: string; budgets: { category: string; monthlyPaise: number }[] }) {
  const sum = useMemo(() => summarize(snap.transactions, month), [snap, month]);
  const tr = useMemo(() => trend(snap.transactions, month), [snap, month]);
  const use = budgetUse(budgets, sum);
  const top = sum.byCategory[0]?.paise ?? 0;
  const maxTrend = Math.max(1, ...tr.map(t => Math.max(t.incomePaise, t.expensePaise)));
  return (
    <>
      <section className="card">
        <div className="row between"><span>Income</span><span className="good">+{formatRupees(sum.incomePaise)}</span></div>
        <div className="row between"><span>Spent</span><span className="bad">−{formatRupees(sum.expensePaise)}</span></div>
        <div className="row between"><strong>Net</strong><strong className={sum.netPaise >= 0 ? 'good' : 'bad'}>{sum.netPaise >= 0 ? '+' : '−'}{formatRupees(sum.netPaise)}</strong></div>
      </section>
      <section className="card">
        <h2>By category</h2>
        {sum.byCategory.length === 0 && <p className="muted">No spending this month.</p>}
        {sum.byCategory.map(c => (
          <div key={c.category}>
            <div className="row between"><span>{c.category}</span><span>{formatRupees(c.paise)}</span></div>
            <div className="bar" role="presentation"><div style={{ width: `${Math.round((c.paise * 100) / top)}%`, height: 6, background: 'var(--accent, #4f46e5)', borderRadius: 3 }} /></div>
          </div>
        ))}
      </section>
      {use.length > 0 && (
        <section className="card">
          <h2>Budgets</h2>
          {use.map(u => (
            <div key={u.category}>
              <div className="row between"><span>{u.category}</span><span className={u.over ? 'bad' : 'muted'}>{formatRupees(u.spentPaise)} of {formatRupees(u.budgetPaise)} · {u.percent}%</span></div>
              <progress max={100} value={Math.min(100, u.percent)} aria-label={`${u.category} budget used`} />
              {u.over && <div className="bad small">Over by {formatRupees(u.spentPaise - u.budgetPaise)}</div>}
            </div>
          ))}
        </section>
      )}
      <section className="card">
        <h2>Last 6 months</h2>
        <svg viewBox="0 0 240 100" role="img" aria-label="Income and spending for the last 6 months" width="100%">
          {tr.map((t, i) => (
            <g key={t.month}>
              <rect x={i * 40 + 6} y={80 - (t.incomePaise * 70) / maxTrend} width={13} height={(t.incomePaise * 70) / maxTrend} fill="#16a34a" />
              <rect x={i * 40 + 21} y={80 - (t.expensePaise * 70) / maxTrend} width={13} height={(t.expensePaise * 70) / maxTrend} fill="#dc2626" />
              <text x={i * 40 + 20} y={94} fontSize="9" textAnchor="middle" fill="currentColor">{t.month.slice(5)}</text>
            </g>
          ))}
        </svg>
        <p className="muted small">Green = income, red = spending.</p>
      </section>
    </>
  );
}

function Entries({ client, gid, snap, month, onChanged }: { client: SpliterClient; gid: string; snap: Snapshot; month: string; onChanged: () => void }) {
  const me = snap.me.userId;
  const [type, setType] = useState<'Expense' | 'Income'>('Expense');
  const [filter, setFilter] = useState('');
  const [item, setItem] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('Food');
  const [date, setDate] = useState(today());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cats = type === 'Income' ? incomeCategories() : expenseCategories();
  const rows = snap.transactions
    .filter(t => t.kind !== 'PAYMENT' && monthOf(t.date) === month && (!filter || t.category === filter))
    .sort((a, b) => b.date.localeCompare(a.date));

  const switchType = (t: 'Expense' | 'Income') => { setType(t); setCategory(t === 'Income' ? 'Salary' : 'Food'); };

  const add = async (e: FormEvent) => {
    e.preventDefault();
    const paise = parseRupees(amount);
    if (paise === null) { setError('Enter an amount like 250 or 250.50.'); return; }
    if (!item.trim()) { setError('Add a short note.'); return; }
    setBusy(true); setError(null);
    try {
      await callIn(client, gid, 'addExpense', { date, item: item.trim(), amount: paise / 100, paidBy: me, splitAmong: [me], category, entryType: type, requestId: newRequestId() });
      setItem(''); setAmount('');
      onChanged();
    } catch (err) { setError(errMsg(err)); } finally { setBusy(false); }
  };

  const remove = async (id: string) => {
    if (!window.confirm('Delete this entry?')) return;
    try { await callIn(client, gid, 'deleteExpense', { transactionId: id, requestId: newRequestId() }); onChanged(); } catch (err) { setError(errMsg(err)); }
  };

  return (
    <>
      <section className="card">
        <h2>Add an entry</h2>
        <form onSubmit={add}>
          <div className="row">
            <button type="button" className={type === 'Expense' ? '' : 'secondary'} aria-pressed={type === 'Expense'} onClick={() => switchType('Expense')}>Expense</button>
            <button type="button" className={type === 'Income' ? '' : 'secondary'} aria-pressed={type === 'Income'} onClick={() => switchType('Income')}>Income</button>
          </div>
          <label>{type === 'Income' ? 'From' : 'What for'}<input value={item} onChange={e => setItem(e.target.value)} maxLength={80} /></label>
          <label>Amount (₹)<input inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} /></label>
          <label>Category
            <select value={category} onChange={e => setCategory(e.target.value)}>{cats.map(c => <option key={c}>{c}</option>)}</select>
          </label>
          <label>Date<input type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
          {error && <Notice kind="error">{error}</Notice>}
          <button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        </form>
      </section>
      <section className="card">
        <label>Show category
          <select value={filter} onChange={e => setFilter(e.target.value)}>
            <option value="">All</option>
            {[...expenseCategories(), ...incomeCategories()].map(c => <option key={c}>{c}</option>)}
          </select>
        </label>
        {rows.length === 0 && <p className="muted">No entries this month.</p>}
        <ul className="plain">
          {rows.map(t => (
            <li key={t.id} className="row between">
              <span><strong>{t.item}</strong><br /><span className="muted small">{t.date} · {t.category || 'Other'}</span></span>
              <span className="row">
                <span className={isIncome(t) ? 'good' : 'bad'}>{isIncome(t) ? '+' : '−'}{formatRupees(t.amountPaise)}</span>
                <button type="button" className="link" onClick={() => remove(t.id)} aria-label={`Delete ${t.item}`}>Delete</button>
              </span>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function Budgets({ client, gid, snap, month, budgets, onSaved }: { client: SpliterClient; gid: string; snap: Snapshot; month: string; budgets: { category: string; monthlyPaise: number }[]; onSaved: () => void }) {
  const cats = expenseCategories();
  const spent = useMemo(() => new Map(summarize(snap.transactions, month).byCategory.map(c => [c.category, c.paise])), [snap, month]);
  const [edit, setEdit] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = (c: string) => budgets.find(b => b.category === c)?.monthlyPaise ?? 0;
  const shown = (c: string) => edit[c] ?? (current(c) ? String(current(c) / 100) : '');

  const save = async () => {
    setBusy(true); setError(null);
    try {
      for (const c of Object.keys(edit)) {
        const text = edit[c].trim();
        const paise = text === '' ? 0 : parseRupees(text);
        if (paise === null) throw new Error(`Check the amount for ${c}.`);
        if (paise !== current(c)) await callIn(client, gid, 'saveBudget', { category: c, monthlyPaise: paise });
      }
      setEdit({});
      onSaved();
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  };

  return (
    <section className="card">
      <h2>Monthly budgets</h2>
      <p className="muted small">Leave blank for no budget. Spending shown is for {monthLabel(month)}.</p>
      {cats.map(c => (
        <label key={c}>{c} <span className="muted small">(spent {formatRupees(spent.get(c) ?? 0)})</span>
          <input inputMode="decimal" value={shown(c)} onChange={e => setEdit({ ...edit, [c]: e.target.value })} placeholder="No budget" />
        </label>
      ))}
      {error && <Notice kind="error">{error}</Notice>}
      <button type="button" disabled={busy || Object.keys(edit).length === 0} onClick={save}>{busy ? 'Saving…' : 'Save budgets'}</button>
    </section>
  );
}
