/**
 * Group Payments tab (AGENT_BUILD_SPEC.md §10): paste a message or scan a screenshot, review the
 * parsed result, then either record a settlement, apply a refund, add as an expense/Ledger income,
 * or skip (with undo). Parsing happens entirely in the browser; only parsed fields are cached
 * (`store/messageCache.ts`), never the original text or screenshot.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import { SpliterError } from '@/api/client';
import { formatRupees, parseRupees } from '@/core/money';
import { parseAny } from '@/core/messages';
import { afterRefund, refundCandidates, suggestPayerByAmount, suggestPayerByName } from '@/core/moneyIn';
import { canEditTxn } from '@/core/permissions';
import { dbGet, dbSet } from '@/store/database';
import { useConsentStore } from '@/store/consent';
import {
  addMessage, isDuplicateMessage, listMessages, removeMessage, updateMessage,
  type MessageDirection, type ParsedMessage,
} from '@/store/messageCache';
import { setAddPrefill } from '@/store/addPrefill';
import { FEATURE_FLAGS } from '@/config/featureFlags';
import { useSessionStore } from '@/store/session';
import type { GroupOutletContext } from '@/features/groups/GroupShell';

const ALWAYS_SKIP_KEY = 'alwaysSkipCounterparties';
type StatusFilter = 'TO_REVIEW' | 'ADDED' | 'SKIPPED' | 'ALL';
type DirectionFilter = 'ALL' | MessageDirection;

const todayIso = () => new Date().toISOString().slice(0, 10);

export default function PaymentsTab() {
  const { backendId, groupId, snapshot, ctx, client, refresh } = useOutletContext<GroupOutletContext>();
  const navigate = useNavigate();
  const sessions = useSessionStore((s) => s.sessions);
  const consent = useConsentStore((s) => s.record);
  const acceptConsent = useConsentStore((s) => s.accept);

  const [messages, setMessages] = useState<ParsedMessage[]>([]);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('TO_REVIEW');
  const [directionFilter, setDirectionFilter] = useState<DirectionFilter>('ALL');
  const [search, setSearch] = useState('');
  const [minText, setMinText] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [lastSkipped, setLastSkipped] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const ledgerSpace = useMemo(
    () => Object.values(sessions).flatMap((s) => s.memberships.map((m) => ({ backendId: s.backendId, ...m }))).find((m) => m.kind === 'PERSONAL'),
    [sessions],
  );

  async function reload() {
    setMessages(await listMessages());
  }
  useEffect(() => { reload(); }, []);

  const visible = messages.filter((m) => {
    if (statusFilter !== 'ALL' && m.status !== statusFilter) return false;
    if (directionFilter !== 'ALL' && m.direction !== directionFilter) return false;
    const minPaise = minText.trim() ? parseRupees(minText) : null;
    if (minPaise !== null && m.amountPaise < minPaise) return false;
    if (dateFrom && (m.date ?? '') < dateFrom) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const hay = `${m.counterparty ?? ''} ${m.reference ?? ''} ${(m.amountPaise / 100).toFixed(2)}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const counts = { TO_REVIEW: 0, ADDED: 0, SKIPPED: 0, ALL: messages.length } as Record<StatusFilter, number>;
  messages.forEach((m) => { counts[m.status] += 1; });

  async function skipAllVisible() {
    const pending = visible.filter((m) => m.status === 'TO_REVIEW');
    if (pending.length === 0 || !confirm(`Skip ${pending.length} message${pending.length === 1 ? '' : 's'}?`)) return;
    for (const m of pending) await updateMessage(m.id, { status: 'SKIPPED' });
    await reload();
  }

  async function ingest(text: string, source: ParsedMessage['source']) {
    setParseError(null);
    setNotice(null);
    const parsed = parseAny(text);
    if (!parsed.direction || !parsed.amountPaise) {
      setPasteText(text);
      setParseError(source === 'SCREENSHOT_SCAN'
        ? "Read the screenshot, but couldn't find a payment amount in it. The text it found is in the box below — edit it and press Parse, or add the expense manually."
        : "Couldn't find an amount and a debit/credit word in that text. Edit it in the box below and press Parse, or add the expense manually.");
      return;
    }
    const candidate: ParsedMessage = {
      id: crypto.randomUUID(), createdAt: Date.now(), direction: parsed.direction, amountPaise: parsed.amountPaise,
      counterparty: parsed.counterparty, reference: parsed.ref, source, status: 'TO_REVIEW',
    };
    const existing = await listMessages();
    const always = (await dbGet<string[]>('meta', ALWAYS_SKIP_KEY)) ?? [];
    if (candidate.counterparty && always.includes(candidate.counterparty.toLowerCase())) candidate.status = 'SKIPPED';
    if (isDuplicateMessage(candidate, existing)) {
      setNotice('This looks like something already in the list, so it was not added again.');
      return;
    }
    await addMessage(candidate);
    setPasteText('');
    await reload();
  }

  async function handlePasteButton() {
    try {
      const text = await navigator.clipboard.readText();
      if (text.trim()) { setPasteText(text); await ingest(text, 'PASTE'); return; }
    } catch { /* fall back to the text area below */ }
    setParseError('Paste the message text into the box below and press Parse.');
  }

  async function handleScreenshot(file: File) {
    if (!consent?.optional.screenshotScan) {
      const ok = window.confirm('Scan screenshots for payment details in your browser? Nothing is uploaded or kept — only the parsed amount/reference.');
      if (!ok) return;
      await acceptConsent({ ...consent?.optional, screenshotScan: true });
    }
    setBusy('ocr');
    setParseError(null);
    try {
      const { createWorker } = await import('tesseract.js');
      const worker = await createWorker('eng', 1, {
        workerPath: '/ocr/worker.min.js',
        corePath: '/ocr',
        langPath: '/ocr/lang',
        gzip: true,
      });
      let data;
      try {
        ({ data } = await worker.recognize(file));
      } finally {
        await worker.terminate();
      }
      await ingest(data.text, 'SCREENSHOT_SCAN');
    } catch {
      setParseError("Couldn't read that screenshot automatically. On iPhone, touch and hold the text in the screenshot → Copy, then paste it into the box below.");
    } finally {
      setBusy(null);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function alwaysSkip(msg: ParsedMessage) {
    const name = msg.counterparty?.toLowerCase();
    if (!name) return;
    const list = (await dbGet<string[]>('meta', ALWAYS_SKIP_KEY)) ?? [];
    if (!list.includes(name)) await dbSet('meta', ALWAYS_SKIP_KEY, [...list, name]);
    for (const m of messages.filter((x) => x.status === 'TO_REVIEW' && x.counterparty?.toLowerCase() === name)) await updateMessage(m.id, { status: 'SKIPPED' });
    setNotice(`Future messages from ${msg.counterparty} will be skipped automatically.`);
    await reload();
  }

  async function skip(id: string) {
    await updateMessage(id, { status: 'SKIPPED' });
    setLastSkipped(id);
    await reload();
  }
  async function undoSkip(id: string) {
    await updateMessage(id, { status: 'TO_REVIEW' });
    setLastSkipped(null);
    await reload();
  }

  async function markAdded(id: string, transactionId: string) {
    await updateMessage(id, { status: 'ADDED', addedTo: { backendId, groupId, transactionId } });
    await reload();
  }

  async function settle(msg: ParsedMessage, memberId: string) {
    setBusy(msg.id);
    try {
      const from = msg.direction === 'OUT' ? snapshot.me.userId : memberId;
      const to = msg.direction === 'OUT' ? memberId : snapshot.me.userId;
      const result = await client.call('recordPayment', {
        groupId, from, to, amount: msg.amountPaise / 100, date: msg.date ?? todayIso(),
        paymentRef: msg.reference, paymentMode: 'ONLINE',
      });
      await markAdded(msg.id, result.transactionId);
      await refresh();
    } catch (e) {
      setParseError(e instanceof SpliterError ? e.message : "Couldn't record that settlement");
    } finally {
      setBusy(null);
    }
  }

  async function refund(msg: ParsedMessage, txnId: string) {
    const txn = snapshot.transactions.find((t) => t.id === txnId);
    if (!txn) return;
    const result = afterRefund(txn, msg.amountPaise);
    if (!result) { setParseError('That refund is too large, or would leave an exact share at nothing.'); return; }
    setBusy(msg.id);
    try {
      await client.call('updateExpense', {
        groupId, transactionId: txn.id, date: txn.date, item: txn.item, amount: result.amountPaise / 100,
        paidBy: txn.paidBy, splitAmong: result.splitAmong, splitType: result.splitType, splitValues: result.splitValues,
        paymentMode: txn.paymentMode, paymentApp: txn.paymentApp, paymentAppName: txn.paymentAppName,
        paymentRef: txn.paymentRef, payee: txn.payee,
      });
      await markAdded(msg.id, txn.id);
      await refresh();
    } catch (e) {
      setParseError(e instanceof SpliterError ? e.message : "Couldn't apply that refund");
    } finally {
      setBusy(null);
    }
  }

  function addAsExpense(msg: ParsedMessage) {
    setAddPrefill({
      amountPaise: msg.amountPaise, payee: msg.counterparty, paymentRef: msg.reference, date: msg.date,
      entrySource: msg.source === 'SCREENSHOT_SCAN' ? 'SCREENSHOT_SCAN' : 'SMS', entryType: 'Expense',
      target: { backendId, groupId },
    });
    navigate('/add');
  }

  function toLedger(msg: ParsedMessage) {
    if (!ledgerSpace) return;
    setAddPrefill({
      amountPaise: msg.amountPaise, payee: msg.counterparty, paymentRef: msg.reference, date: msg.date,
      entrySource: msg.source === 'SCREENSHOT_SCAN' ? 'SCREENSHOT_SCAN' : 'SMS',
      entryType: msg.direction === 'IN' ? 'Income' : 'Expense',
      target: { backendId: ledgerSpace.backendId, groupId: ledgerSpace.groupId },
    });
    navigate('/add');
  }

  const members = snapshot.members.filter((m) => m.status === 'Active' && m.userId !== snapshot.me.userId);
  const suggestionByAmount = (amountPaise: number) => suggestPayerByAmount(snapshot.suggestions.map((s) => ({ fromId: s.fromId, paise: s.paise })), amountPaise);

  return (
    <section className="payments-tab">
      <h2>Payments</h2>
      <p>Paste a bank/UPI message, or upload a screenshot — read only in this browser, nothing is uploaded.</p>

      <p className="page-actions">
        <button type="button" onClick={handlePasteButton}>Paste a message</button>
        <button type="button" disabled={busy === 'ocr'} onClick={() => fileRef.current?.click()}>
          {busy === 'ocr' ? 'Reading…' : 'Upload screenshot'}
        </button>
        <input
          ref={fileRef} type="file" accept="image/*" hidden
          onChange={(e) => { const f = e.target.files?.[0]; if (f) handleScreenshot(f); }}
        />
      </p>
      <p className="paste-box">
        <label htmlFor="paste-box">Or paste the text here</label>
        <textarea id="paste-box" rows={3} value={pasteText} onChange={(e) => setPasteText(e.target.value)} />
        <button type="button" disabled={!pasteText.trim()} onClick={() => ingest(pasteText, 'PASTE')}>Parse</button>
      </p>
      {notice && <p>{notice}</p>}
      {parseError && <p role="alert">{parseError} <Link to="/add">Add manually</Link></p>}

      <fieldset className="filter-group">
        <legend>Status</legend>
        <span className="chip-row">
        {(['TO_REVIEW', 'ADDED', 'SKIPPED', 'ALL'] as StatusFilter[]).map((s) => (
          <label key={s} className="chip"><input type="radio" name="pay-status" checked={statusFilter === s} onChange={() => setStatusFilter(s)} /> {s.replace('_', ' ')} ({counts[s]})</label>
        ))}
        </span>
      </fieldset>
      <fieldset className="filter-group">
        <legend>Direction</legend>
        <span className="chip-row">
        {(['ALL', 'OUT', 'IN'] as DirectionFilter[]).map((d) => (
          <label key={d} className="chip"><input type="radio" name="pay-direction" checked={directionFilter === d} onChange={() => setDirectionFilter(d)} /> {d === 'ALL' ? 'All' : d === 'OUT' ? 'Money out' : 'Money in'}</label>
        ))}
        </span>
      </fieldset>
      <div className="filter-grid">
      <div><label htmlFor="pay-search">Search</label>
      <input id="pay-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Merchant, reference, amount…" /></div>

      <div><label htmlFor="pay-min">Minimum amount (₹)</label>
      <input id="pay-min" inputMode="decimal" value={minText} onChange={(e) => setMinText(e.target.value)} /></div>
      <div><label htmlFor="pay-from">From date</label>
      <input id="pay-from" type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} /></div>
      </div>
      {statusFilter === 'TO_REVIEW' && visible.length > 1 && (
        <p><button type="button" onClick={skipAllVisible}>Skip all {visible.length} shown</button></p>
      )}

      <ul>
        {visible.map((msg) => (
          <li key={msg.id}>
            <strong style={{ color: msg.direction === 'IN' ? 'green' : 'crimson' }}>
              {msg.direction === 'IN' ? '+' : '−'}{formatRupees(msg.amountPaise)}
            </strong>
            {msg.counterparty && ` · ${msg.counterparty}`}
            {msg.reference && ` · Ref ${msg.reference}`}
            {' · '}{msg.status.replace('_', ' ').toLowerCase()}
            {msg.status === 'TO_REVIEW' && (
              <div>
                {msg.direction === 'OUT' ? (
                  <>
                    <button type="button" disabled={busy === msg.id} onClick={() => addAsExpense(msg)}>Add as expense</button>{' '}
                    <SettleControl members={members} suggested={suggestionByAmount(msg.amountPaise)} disabled={busy === msg.id} onSettle={(id) => settle(msg, id)} label="Settle up" />{' '}
                    {FEATURE_FLAGS.personalLedger && ledgerSpace && <button type="button" disabled={busy === msg.id} onClick={() => toLedger(msg)}>Ledger</button>}
                  </>
                ) : (
                  <>
                    <SettleControl members={members} suggested={suggestPayerByName(members, msg.counterparty) ?? suggestionByAmount(msg.amountPaise)} disabled={busy === msg.id} onSettle={(id) => settle(msg, id)} label="Settlement" />{' '}
                    <RefundControl
                      candidates={refundCandidates(snapshot.transactions).filter((t) => canEditTxn(ctx, t))}
                      refundPaise={msg.amountPaise}
                      disabled={busy === msg.id}
                      onRefund={(txnId) => refund(msg, txnId)}
                    />{' '}
                    {FEATURE_FLAGS.personalLedger && ledgerSpace && <button type="button" disabled={busy === msg.id} onClick={() => toLedger(msg)}>Ledger income</button>}
                  </>
                )}
                {' '}<button type="button" onClick={() => skip(msg.id)}>Skip</button>
                {msg.counterparty && <>{' '}<button type="button" onClick={() => alwaysSkip(msg)}>Always skip {msg.counterparty}</button></>}
              </div>
            )}
            {msg.status === 'SKIPPED' && lastSkipped === msg.id && (
              <button type="button" onClick={() => undoSkip(msg.id)}>Undo</button>
            )}
            {msg.status === 'ADDED' && <button type="button" onClick={() => removeMessage(msg.id).then(reload)}>Remove from list</button>}
          </li>
        ))}
        {visible.length === 0 && <li>Nothing here.</li>}
      </ul>
    </section>
  );
}

function SettleControl({ members, suggested, disabled, onSettle, label }: {
  members: { userId: string; name: string }[]; suggested: string | null; disabled: boolean;
  onSettle: (userId: string) => void; label: string;
}) {
  const [memberId, setMemberId] = useState(suggested ?? '');
  return (
    <span>
      <select aria-label={`${label} with`} value={memberId} onChange={(e) => setMemberId(e.target.value)}>
        <option value="">Choose who…</option>
        {members.map((m) => <option key={m.userId} value={m.userId}>{m.name}{m.userId === suggested ? ' (suggested)' : ''}</option>)}
      </select>
      <button type="button" disabled={disabled || !memberId} onClick={() => onSettle(memberId)}>{label}</button>
    </span>
  );
}

function RefundControl({ candidates, refundPaise, disabled, onRefund }: {
  candidates: { id: string; item: string; amountPaise: number }[]; refundPaise: number; disabled: boolean;
  onRefund: (txnId: string) => void;
}) {
  const [txnId, setTxnId] = useState('');
  const eligible = candidates.filter((c) => refundPaise < c.amountPaise);
  return (
    <span>
      <select aria-label="Refund which expense" value={txnId} onChange={(e) => setTxnId(e.target.value)}>
        <option value="">Refund which expense…</option>
        {eligible.map((c) => <option key={c.id} value={c.id}>{c.item || 'Expense'} ({formatRupees(c.amountPaise)})</option>)}
      </select>
      <button type="button" disabled={disabled || !txnId} onClick={() => onRefund(txnId)}>Refund</button>
    </span>
  );
}
