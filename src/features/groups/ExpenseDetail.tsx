import { useEffect, useRef } from 'react';
import type { Member, Txn } from '@/api/spliter-api';
import { formatRupees } from '@/core/money';
import { perPersonShares, splitDescription } from '@/core/expenseQuery';
import { canDeleteTxn, canEditTxn, type PermissionContext } from '@/core/permissions';

/** Why Edit/Delete are unavailable, in the app's wording; null when at least one is allowed. */
export function blockedReason(ctx: PermissionContext, t: Txn): string | null {
  if (canEditTxn(ctx, t) || canDeleteTxn(ctx, t)) return null;
  if (t.kind === 'PAYMENT') return 'Only the payer, the receiver or an admin can remove a payment.';
  if (ctx.locked) return 'The admin has locked this group.';
  return 'Only the admin or the person who paid can change this entry.';
}

export function ExpenseDetail({
  txn, members, ctx, busy, onClose, onEdit, onDelete,
}: {
  txn: Txn;
  members: Member[];
  ctx: PermissionContext;
  busy: boolean;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const nameOf = (id: string) => members.find((m) => m.userId === id)?.name ?? id;
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const isPayment = txn.kind === 'PAYMENT';
  const reason = blockedReason(ctx, txn);
  const tags = [
    txn.paymentMode === 'ONLINE' ? 'Online' : 'Manual',
    txn.paymentApp && (txn.paymentAppName || txn.paymentApp),
    txn.paymentRef && `Ref ${txn.paymentRef}`,
    txn.entrySource === 'SCREENSHOT_SCAN' && 'From screenshot',
    txn.entrySource === 'SMS' && 'From bank message',
    txn.verified && 'Confirmed by you',
  ].filter(Boolean) as string[];

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <section className="sheet" role="dialog" aria-modal="true" aria-labelledby="expense-detail-title" onClick={(e) => e.stopPropagation()}>
        <header className="sheet__header">
          <div>
            <p className="eyebrow">{isPayment ? 'SETTLEMENT' : 'EXPENSE'}</p>
            <h2 id="expense-detail-title">{txn.item || (isPayment ? 'Settlement' : 'Expense')}</h2>
          </div>
          <strong className="sheet__amount">{formatRupees(txn.amountPaise)}</strong>
        </header>
        <dl className="detail-list">
          <div><dt>Date</dt><dd>{txn.date}</dd></div>
          {isPayment ? (
            <div><dt>Payment</dt><dd>{nameOf(txn.paidBy)} paid {nameOf(txn.splitAmong[0])}</dd></div>
          ) : (
            <>
              <div><dt>Paid by</dt><dd>{nameOf(txn.paidBy)}</dd></div>
              <div><dt>Split</dt><dd>{splitDescription(txn)}</dd></div>
            </>
          )}
          {txn.payee && <div><dt>Paid to</dt><dd>{txn.payee}</dd></div>}
          <div><dt>Added by</dt><dd>{nameOf(txn.createdBy)}{txn.edited ? ' · edited' : ''}</dd></div>
        </dl>
        {tags.length > 0 && <p className="tag-row">{tags.map((t) => <span className="tag" key={t}>{t}</span>)}</p>}
        {!isPayment && (
          <>
            <h3>Each person's share</h3>
            <ul className="share-list">
              {perPersonShares(txn).map((s) => (
                <li key={s.userId}><span>{nameOf(s.userId)}</span><strong>{formatRupees(s.paise)}</strong></li>
              ))}
            </ul>
          </>
        )}
        {reason && <p className="notice">{reason}</p>}
        <footer className="sheet__actions">
          {canEditTxn(ctx, txn) && <button className="button button--primary" type="button" onClick={onEdit}>Edit</button>}
          {canDeleteTxn(ctx, txn) && (
            <button className="button button--quiet" type="button" disabled={busy} onClick={onDelete}>{isPayment ? 'Remove' : 'Delete'}</button>
          )}
          <button className="button button--quiet" type="button" ref={closeRef} onClick={onClose}>Close</button>
        </footer>
      </section>
    </div>
  );
}
