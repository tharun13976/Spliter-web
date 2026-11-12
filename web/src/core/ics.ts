import type { Bill } from '../api/spliter-api.d.ts';
import { addDays, anchorFor } from './bills.ts';

/** Calendar (.ics) export for bills. RFC 5545: CRLF line ends, lines folded at 75 octets, text escaped. */

const enc = new TextEncoder();

/** Escape TEXT values and drop control characters (bill names are user input). */
export function escapeText(s: string): string {
  return s
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
}

/** Fold a content line so no line is longer than 75 octets, never splitting a UTF-8 character. */
export function fold(line: string): string {
  if (enc.encode(line).length <= 75) return line;
  const out: string[] = [];
  let cur = '', size = 0, limit = 75;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (size + n > limit) { out.push(cur); cur = ' '; size = 1; limit = 75; }
    cur += ch; size += n;
  }
  out.push(cur);
  return out.join('\r\n');
}

const compact = (d: string) => d.replace(/-/g, '');

function stamp(now: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${now.getUTCFullYear()}${p(now.getUTCMonth() + 1)}${p(now.getUTCDate())}T${p(now.getUTCHours())}${p(now.getUTCMinutes())}${p(now.getUTCSeconds())}Z`;
}

/** RRULE for a repeating bill, or null for a one-off. Day 29-31 and 29 Feb use "last valid day" rules. */
export function rrule(b: Pick<Bill, 'repeat' | 'interval' | 'dueDate'>): string | null {
  const n = Math.max(1, Math.floor(b.interval) || 1);
  const iv = n > 1 ? `;INTERVAL=${n}` : '';
  switch (b.repeat) {
    case 'NONE': return null;
    case 'DAILY': return `RRULE:FREQ=DAILY${iv}`;
    case 'WEEKLY': return `RRULE:FREQ=WEEKLY${iv}`;
    case 'MONTHLY': {
      const a = Number(anchorFor('MONTHLY', b.dueDate));
      if (a <= 28) return `RRULE:FREQ=MONTHLY${iv};BYMONTHDAY=${a}`;
      const days = [28, 29, 30, 31].filter(d => d <= a).join(',');
      return `RRULE:FREQ=MONTHLY${iv};BYMONTHDAY=${days};BYSETPOS=-1`;
    }
    case 'YEARLY': {
      const a = Number(anchorFor('YEARLY', b.dueDate));
      return a === 229 ? `RRULE:FREQ=YEARLY${iv};BYMONTH=2;BYMONTHDAY=28,29;BYSETPOS=-1` : `RRULE:FREQ=YEARLY${iv}`;
    }
  }
}

/** Alarm offset from the start of the all-day event, e.g. 9:00 one day before -> "-P0DT15H0M". */
export function alarmTrigger(remindTime: string, beforeDays: number): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec(remindTime);
  const minutes = (m ? Number(m[1]) * 60 + Number(m[2]) : 9 * 60) - Math.max(0, beforeDays) * 1440;
  const abs = Math.abs(minutes);
  const d = Math.floor(abs / 1440), h = Math.floor((abs % 1440) / 60), mi = abs % 60;
  return `${minutes < 0 ? '-' : ''}P${d}DT${h}H${mi}M`;
}

export function billEvent(b: Bill, now: Date, currency = '₹'): string[] {
  const lines = ['BEGIN:VEVENT', `UID:${b.billId.replace(/[^A-Za-z0-9._-]/g, '')}@spliter`, `DTSTAMP:${stamp(now)}`,
    `DTSTART;VALUE=DATE:${compact(b.dueDate)}`, `DTEND;VALUE=DATE:${compact(addDays(b.dueDate, 1))}`];
  const amount = b.amountVaries ? 'amount varies' : `${currency}${(b.amountPaise / 100).toFixed(2)}`;
  lines.push(`SUMMARY:${escapeText(`${b.name} (${amount})`)}`);
  const desc = [b.category && `Category: ${b.category}`, b.notes].filter(Boolean).join('\n');
  if (desc) lines.push(`DESCRIPTION:${escapeText(desc)}`);
  const r = rrule(b);
  if (r) lines.push(r);
  const days = b.remindBeforeDays?.length ? [...new Set(b.remindBeforeDays)].sort((x, y) => x - y) : [0];
  for (const n of days) {
    lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escapeText(`${b.name} is due`)}`, `TRIGGER:${alarmTrigger(b.remindTime, n)}`, 'END:VALARM');
  }
  lines.push('END:VEVENT');
  return lines;
}

/** A calendar with one event per bill. Paused bills are skipped. */
export function buildIcs(bills: Bill[], now: Date = new Date()): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Spliter//Bills//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  for (const b of bills) if (b.active) lines.push(...billEvent(b, now));
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
