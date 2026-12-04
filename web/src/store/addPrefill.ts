/**
 * One-shot handoff from the Payments review list to `/add` (AGENT_BUILD_SPEC.md §10.5/§10.6): "Add as
 * expense" and the Ledger actions route through the normal Add form for review/confirm instead of
 * writing silently. `sessionStorage` is enough — this is transient, read once, and never a message's
 * original text (only the already-parsed fields).
 */
const KEY = 'spliter.addPrefill';

export interface AddPrefill {
  amountPaise: number;
  item?: string;
  payee?: string;
  date?: string;
  paymentRef?: string;
  entrySource: 'SMS' | 'SCREENSHOT_SCAN';
  entryType: 'Expense' | 'Income';
  /** When set and it matches a signed-in space, Add skips straight to that destination's form. */
  target?: { backendId: string; groupId: string } | null;
}

export function setAddPrefill(p: AddPrefill): void {
  try { sessionStorage.setItem(KEY, JSON.stringify(p)); } catch { /* best-effort */ }
}

export function takeAddPrefill(): AddPrefill | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    sessionStorage.removeItem(KEY);
    return JSON.parse(raw) as AddPrefill;
  } catch {
    return null;
  }
}
