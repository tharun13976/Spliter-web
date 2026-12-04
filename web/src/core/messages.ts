/**
 * Bank / UPI payment-message parser (AGENT_BUILD_SPEC.md §10.3), a web port of `SmsParser.parseAny`.
 * Pure text in, parsed fields out — never stores or re-exposes the original message text itself.
 * Verified against docs/test-vectors/messages.json: every case must yield the same direction, amount,
 * counterparty and reference as the Android parser.
 */
export type MessageDirection = 'OUT' | 'IN';

export interface ParsedAny {
  direction: MessageDirection | null;
  amountPaise?: number;
  counterparty?: string;
  ref?: string;
}

/** Reject patterns checked before any direction/amount logic — these always mean "ignore". */
const REJECT_PATTERNS: RegExp[] = [
  /\botp\b/i,
  /verification code/i,
  /will be (credited|debited|refunded)/i,
  /\bwithin\s+\d+[-\s]?\d*\s*(working\s+)?days?\b/i,
  /\bin\s+\d+-\d+\s+days?\b/i,
  /has requested|approve in your app|collect request/i,
  /\b(failed|declined)\b/i,
  /\bstatement\b|\bdues?\b/i,
  /\bmandate\b|auto.?debit/i,
  /cashback|%\s*off|\bwin\b.*(cashback|prize|offer)/i,
];

/** Strong debit verbs; bare "debit" is excluded right before "card" ("debit card PIN" is not a transaction). */
const STRONG_DEBIT = /\b(debited|withdrawn|withdrawal|spent|charged|deducted|purchased?|debit)\b/gi;
/** Weak debit words only count when no credit word is present elsewhere in the message. */
const WEAK_DEBIT = /\b(sent|paid|transferred|dr)\b|txn of|payment of/gi;
const CREDIT_WORD = /\b(credited|received|deposited|refunded)\b|added to|refund of|refund processed|paid you|sent you/gi;

const AMOUNT = /(?:Rs\.?|INR|₹)\s?([\d,]+(?:\.\d{1,2})?)/gi;

function toPaise(raw: string): number {
  return Math.round(parseFloat(raw.replace(/,/g, '')) * 100);
}

interface Hit { index: number; text: string }

function findAll(re: RegExp, body: string): Hit[] {
  const out: Hit[] = [];
  let m: RegExpExecArray | null;
  const r = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
  while ((m = r.exec(body))) out.push({ index: m.index, text: m[0] });
  return out;
}

function findAmount(body: string): { index: number; paise: number } | null {
  const hits: { index: number; paise: number }[] = [];
  let m: RegExpExecArray | null;
  AMOUNT.lastIndex = 0;
  while ((m = AMOUNT.exec(body))) {
    const before = body.slice(Math.max(0, m.index - 20), m.index).toLowerCase();
    if (before.includes('avl bal') || before.includes('avl lmt') || before.includes('limit')) continue;
    hits.push({ index: m.index, paise: toPaise(m[1]) });
  }
  return hits.length > 0 ? hits[0] : null;
}

function findCounterparty(body: string): string | undefined {
  const attempts: RegExp[] = [
    /\b([A-Za-z][\w.]*)\s+paid you\b/i,
    /\b([A-Za-z][\w.]*)\s+sent you\b/i,
    /\bto\s+vpa\s+\S+\s+([A-Z][A-Z0-9]+)\s+on\b/i,
    /\bfrom\s+vpa\s+([\w.@]+)/i,
    /\btrf from\s+([A-Za-z][A-Za-z\s]*?)\s+refno\b/i,
    /\breceived\s+[₹Rs.\d,\s]+from\s+([A-Za-z][A-Za-z\s]*?)(?:\s+ref\b|\.|$)/i,
    /\bfrom\s+([A-Za-z0-9&.\s]+?)\.\s*(?:avl|$)/i,
    /\bat\s+([A-Z][A-Z0-9]+)\s+on\b/i,
  ];
  for (const re of attempts) {
    const m = re.exec(body);
    if (m && m[1]) return m[1].trim().replace(/\.$/, '');
  }
  return undefined;
}

function findRef(body: string): string | undefined {
  const ref = /\bref(?:no)?[:.]?\s*(\d{6,})/i.exec(body);
  if (ref) return ref[1];
  const upi = /\bupi\D{0,4}(\d{6,})/i.exec(body);
  if (upi) return upi[1];
  return undefined;
}

/** Port of `SmsParser.parseAny`: both directions, OTP/promo/request/future-tense/statement rejected. */
export function parseAny(body: string): ParsedAny {
  if (REJECT_PATTERNS.some((re) => re.test(body))) return { direction: null };

  const amount = findAmount(body);
  if (!amount) return { direction: null };

  const creditHits = findAll(CREDIT_WORD, body);
  const strongDebitHits = findAll(STRONG_DEBIT, body).filter((h) => {
    if (!/^debit$/i.test(h.text)) return true;
    return !/^\s*card/i.test(body.slice(h.index + h.text.length, h.index + h.text.length + 6));
  });
  const weakDebitHits = creditHits.length === 0 ? findAll(WEAK_DEBIT, body) : [];
  const debitHits = [...strongDebitHits, ...weakDebitHits];

  let direction: MessageDirection | null;
  if (creditHits.length > 0 && debitHits.length === 0) direction = 'IN';
  else if (creditHits.length === 0 && debitHits.length > 0) direction = 'OUT';
  else if (creditHits.length > 0 && debitHits.length > 0) {
    const nearest = (hits: Hit[]) => Math.min(...hits.map((h) => Math.abs(h.index - amount.index)));
    direction = nearest(debitHits) <= nearest(creditHits) ? 'OUT' : 'IN';
  } else {
    direction = null;
  }
  if (!direction) return { direction: null };

  return { direction, amountPaise: amount.paise, counterparty: findCounterparty(body), ref: findRef(body) };
}
