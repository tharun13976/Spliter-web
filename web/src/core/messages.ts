/**
 * Reads a pasted bank / UPI message in both directions (port of SmsParser.parseAny).
 * Pure and offline: nothing is stored or sent. Checked against docs/test-vectors/messages.json.
 */
export type Direction = 'OUT' | 'IN';
export interface ParsedMessage {
  direction: Direction;
  amountPaise: number;
  counterparty: string | null;
  ref: string | null;
  /** yyyy-MM-dd, only when the date in the text is within 3 days of `nowMs` */
  date: string | null;
  /** De-duplication key, `R:<ref>` when the message has a UPI reference */
  key: string | null;
}

const AMOUNT = /(?:\brs\.?|\binr|₹)\s*([\d,]+(?:\.\d{1,2})?)/i;
const REJECT = /\botp\b|one[- ]time password|\bwill be (?:credited|debited)\b|\brequested\b|\bfailed\b|\bunsuccessful\b|\bdeclined\b|\bstatement\b|\bcashback\b|\bupto\b|% off|\boffer\b|\bmandate\b/i;
const CREDIT = /\b(?:credited|received|deposited|refunded|added to|refund of|(?:paid|sent)\s+you)\b/gi;
const REF = /\b(\d{12})\b/;
const STOP = String.raw`(?=\s+(?:on|ref|refno|upi|via|utr|using|from|for|avl)\b|\s*[(,;]|\.\s|\.$|$)`;
const NAME = String.raw`([A-Za-z0-9][A-Za-z0-9&.' -]*?)`;
const VPA = new RegExp(String.raw`\bVPA\s+(\S+?)(?:\s+([A-Za-z][A-Za-z0-9 &.'-]*?))?${STOP}`, 'i');
const PAID_YOU = /^\s*([A-Za-z][A-Za-z .'-]{0,40}?)\s+(?:paid|sent)\s+you\b/i;
const TO_RE = new RegExp(String.raw`\b(?:to|at|towards)\s+${NAME}${STOP}`, 'i');
const FROM_RE = new RegExp(String.raw`\bfrom\s+${NAME}${STOP}`, 'i');
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function nearest(re: RegExp, text: string, at: number): number {
  let best = Infinity;
  for (const m of text.matchAll(re)) best = Math.min(best, Math.abs((m.index ?? 0) - at));
  return best;
}

function dateIn(text: string, nowMs: number): string | null {
  let y = 0, mo = 0, d = 0;
  const num = /\b(\d{1,2})[-/](\d{1,2})[-/](\d{4}|\d{2})\b/.exec(text);
  const mon = /\b(\d{1,2})[- ]?([A-Za-z]{3})[a-z]*[- ]?(\d{4}|\d{2})\b/.exec(text);
  if (num) { d = +num[1]; mo = +num[2]; y = +num[3]; }
  else if (mon && MONTHS.includes(mon[2].toLowerCase())) { d = +mon[1]; mo = MONTHS.indexOf(mon[2].toLowerCase()) + 1; y = +mon[3]; }
  else return null;
  if (y < 100) y += 2000;
  const t = Date.UTC(y, mo - 1, d);
  const check = new Date(t);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null;
  if (Math.abs(t - nowMs) > 3 * 86_400_000 + 86_400_000) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function counterpartyOf(body: string, dir: Direction): string | null {
  if (dir === 'IN') {
    const p = PAID_YOU.exec(body);
    if (p) return p[1].trim();
  }
  const v = VPA.exec(body);
  if (v) return (v[2] ?? v[1]).trim();
  const m = (dir === 'IN' ? FROM_RE : TO_RE).exec(body);
  return m ? m[1].trim().replace(/[.,;]+$/, '') : null;
}

/** Null for anything that is not a completed payment (OTP, request, failure, offer, future debit, statement). `now` is only used to accept the date in the text. */
export function parseAny(body: string, opts: { nowMs?: number; extraDebitWords?: string[] } = {}): ParsedMessage | null {
  const text = body.replace(/\s+/g, ' ').trim();
  if (!text || REJECT.test(text)) return null;
  const a = AMOUNT.exec(text);
  if (!a) return null;
  const rupees = Number(a[1].replace(/,/g, ''));
  if (!Number.isFinite(rupees) || rupees <= 0) return null;

  const extra = (opts.extraDebitWords ?? []).map(w => w.trim()).filter(Boolean).map(escapeRe);
  const debitWords = ['debited', 'withdrawn', 'spent', 'charged', 'deducted', 'purchased?', 'transferred', 'sent(?!\\s+you\\b)', 'paid(?!\\s+you\\b)', ...extra].join('|');
  const DEBIT = new RegExp(String.raw`\b(?:${debitWords})\b`, 'gi');

  const at = a.index;
  const dd = nearest(DEBIT, text, at);
  const cd = nearest(CREDIT, text, at);
  if (dd === Infinity && cd === Infinity) return null;
  const direction: Direction = dd <= cd ? 'OUT' : 'IN';
  const ref = REF.exec(text)?.[1] ?? null;
  return {
    direction,
    amountPaise: Math.round(rupees * 100),
    counterparty: counterpartyOf(text, direction),
    ref,
    date: opts.nowMs !== undefined ? dateIn(text, opts.nowMs) : null,
    key: ref ? `R:${ref}` : null,
  };
}
