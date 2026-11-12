/** Lenient bank-debit reader for pasted messages (a simplified port of SmsParser.kt; nothing is uploaded or stored). */
export interface Debit { amountPaise: number; merchant: string | null; ref: string | null; date: string | null; looksLikeDebit: boolean }

const REJECT = /\b(otp|one[- ]time|verification code|will be debited|auto[- ]?debit|mandate|refund(?:ed)?|reversal|reversed|failed|declined|statement|outstanding|due)\b|\b(?:requested|request(?:s|ing)?)\s+(?:money|rs|inr|₹)/i;
const STRONG = /\b(debited|debit|withdrawn|withdrawal|spent|charged|deducted|purchase|purchased)\b/i;
const WEAK = /\b(sent|paid|transferred|txn of|payment of|dr)\b/i;
const CREDIT = /\b(credited|received|deposited|refunded|added to)\b/i;
const AMOUNT = /(?:rs\.?|inr|₹)\s*([\d,]+(?:\.\d{1,2})?)/i;
const AMOUNT_AFTER = /([\d,]+\.\d{2})\s*(?:has been\s+)?(?:debited|spent|withdrawn|deducted)/i;
const MERCHANT = /(?:\bto\b|\bat\b|towards|\bVPA\b|\binfo:?)\s+([A-Za-z0-9@._&' -]{2,40}?)(?=\s+(?:on|ref|upi|via|using|from|for)\b|[.,;]|$)/i;
const REF = /\b(\d{12})\b/;

function parseDate(text: string): string | null {
  const iso = /\b(20\d{2})-(\d{2})-(\d{2})\b/.exec(text);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dmy = /\b(\d{1,2})[-/](\d{1,2})[-/](\d{2}|\d{4})\b/.exec(text);
  if (!dmy) return null;
  const y = dmy[3].length === 2 ? '20' + dmy[3] : dmy[3];
  const d = Number(dmy[1]), m = Number(dmy[2]);
  if (d < 1 || d > 31 || m < 1 || m > 12) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Null when no amount can be found at all. `looksLikeDebit` is false when the strict rules would have rejected it: still show the form, but warn. */
export function parseDebit(text: string): Debit | null {
  const m = AMOUNT.exec(text) ?? AMOUNT_AFTER.exec(text);
  if (!m) return null;
  const rupees = Number(m[1].replace(/,/g, ''));
  if (!Number.isFinite(rupees) || rupees <= 0) return null;
  const strong = STRONG.test(text);
  const looksLikeDebit = !REJECT.test(text) && (strong || (WEAK.test(text) && !CREDIT.test(text)));
  return {
    amountPaise: Math.round(rupees * 100),
    merchant: MERCHANT.exec(text)?.[1]?.trim() ?? null,
    ref: REF.exec(text)?.[1] ?? null,
    date: parseDate(text),
    looksLikeDebit,
  };
}
