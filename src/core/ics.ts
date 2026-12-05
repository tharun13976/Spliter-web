/**
 * Calendar (.ics) export for bills (AGENT_BUILD_SPEC.md §11.4): RFC 5545, CRLF line endings, escaped
 * text, `VEVENT`+`VALARM`, 75-octet line folding, and recurrence only where `RRULE` semantics exactly
 * match our repeat rules — DAILY/WEEKLY add a fixed number of days/weeks, which `FREQ=DAILY|WEEKLY;
 * INTERVAL=n` reproduces exactly. MONTHLY/YEARLY clamp-then-restore (31 Jan -> 28 Feb -> 31 Mar) has no
 * exact `RRULE` equivalent (`BYMONTHDAY`/`BYMONTH` would skip or misalign instead of clamping), so those
 * export as a single non-recurring event for the current due date and rely on re-export after each pay/skip.
 */
import type { BillRepeat } from '@/api/spliter-api';

export interface IcsBill {
  billId: string;
  name: string;
  notes?: string;
  dueDate: string; // yyyy-MM-dd
  repeat: BillRepeat;
  interval: number;
  remindBeforeDays: number[];
}

const CRLF = '\r\n';

function escapeText(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

/** 75-octet line folding: continuation lines start with a single space. */
function foldLine(line: string): string {
  const bytes = new TextEncoder();
  if (bytes.encode(line).length <= 75) return line;
  const out: string[] = [];
  let current = '';
  for (const ch of line) {
    const candidate = current + ch;
    if (bytes.encode(candidate).length > 74) {
      out.push(current);
      current = ' ' + ch;
    } else {
      current = candidate;
    }
  }
  if (current) out.push(current);
  return out.join(CRLF);
}

const stamp = () => new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
const asDate = (iso: string) => iso.replace(/-/g, '');

function rrule(repeat: BillRepeat, interval: number): string | null {
  const n = Math.max(1, interval || 1);
  if (repeat === 'DAILY') return `FREQ=DAILY;INTERVAL=${n}`;
  if (repeat === 'WEEKLY') return `FREQ=WEEKLY;INTERVAL=${n}`;
  return null;
}

function buildEvent(bill: IcsBill): string[] {
  const lines: string[] = [];
  lines.push('BEGIN:VEVENT');
  lines.push(`UID:spliter-bill-${bill.billId}@spliter`);
  lines.push(`DTSTAMP:${stamp()}`);
  lines.push(`DTSTART;VALUE=DATE:${asDate(bill.dueDate)}`);
  lines.push(`SUMMARY:${escapeText(bill.name || 'Bill')}`);
  if (bill.notes) lines.push(`DESCRIPTION:${escapeText(bill.notes)}`);
  const rule = rrule(bill.repeat, bill.interval);
  if (rule) lines.push(`RRULE:${rule}`);
  const offsets = bill.remindBeforeDays.length > 0 ? bill.remindBeforeDays : [0];
  for (const days of offsets) {
    lines.push('BEGIN:VALARM');
    lines.push('ACTION:DISPLAY');
    lines.push(`DESCRIPTION:${escapeText(`${bill.name || 'Bill'} is due`)}`);
    lines.push(`TRIGGER:-P${Math.max(0, days)}D`);
    lines.push('END:VALARM');
  }
  lines.push('END:VEVENT');
  return lines;
}

/** Builds one `.ics` file for one or more bills. */
export function buildIcs(bills: IcsBill[]): string {
  const lines: string[] = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Spliter//Bills//EN', 'CALSCALE:GREGORIAN'];
  for (const bill of bills) lines.push(...buildEvent(bill));
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join(CRLF) + CRLF;
}

export function downloadIcs(filename: string, bills: IcsBill[]): void {
  const blob = new Blob([buildIcs(bills)], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.ics') ? filename : `${filename}.ics`;
  a.click();
  URL.revokeObjectURL(url);
}
