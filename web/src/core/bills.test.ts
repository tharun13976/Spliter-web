import { describe, expect, it } from 'vitest';
import { vector } from './vectors';
import { addDays, anchorFor, billStatus, billsDueCount, daysBetween, groupBills, nextDue, repeatLabel } from './bills';
import { alarmTrigger, buildIcs, escapeText, fold, rrule } from './ics';
import type { Bill, BillRepeat } from '../api/spliter-api.d.ts';

interface Case { repeat: BillRepeat; interval: number; due: string; anchor: number | ''; next: string | null }

describe('bills.json next-due vectors', () => {
  const v = vector<{ cases: Case[] }>('bills.json');
  it.each(v.cases.map(c => [`${c.repeat} x${c.interval} ${c.due}`, c] as const))('%s', (_n, c) => {
    expect(nextDue(c.repeat, c.interval, c.due, c.anchor)).toBe(c.next);
  });
  it('anchor from the first due date reproduces the vectors', () => {
    for (const c of v.cases.filter(c => c.repeat === 'MONTHLY' || c.repeat === 'YEARLY')) {
      expect(typeof c.anchor).toBe('number');
    }
    expect(anchorFor('MONTHLY', '2026-01-31')).toBe(31);
    expect(anchorFor('YEARLY', '2028-02-29')).toBe(229);
    expect(anchorFor('WEEKLY', '2026-01-31')).toBe('');
  });
  it('walks 31 Jan through the year without drifting', () => {
    let d: string | null = '2026-01-31';
    const seen: string[] = [];
    for (let i = 0; i < 4; i++) { d = nextDue('MONTHLY', 1, d!, 31); seen.push(d!); }
    expect(seen).toEqual(['2026-02-28', '2026-03-31', '2026-04-30', '2026-05-31']);
  });
});

describe('date helpers and grouping', () => {
  it('adds days across month and year ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(daysBetween('2026-01-01', '2026-03-01')).toBe(59);
  });
  it('statuses', () => {
    expect(billStatus('2026-02-01', '2026-02-02')).toBe('overdue');
    expect(billStatus('2026-02-02', '2026-02-02')).toBe('today');
    expect(billStatus('2026-02-09', '2026-02-02')).toBe('soon');
    expect(billStatus('2026-02-10', '2026-02-02')).toBe('later');
  });
  const mk = (billId: string, dueDate: string, active = true) => ({ billId, dueDate, active }) as unknown as Bill;
  it('groups and counts', () => {
    const bills = [mk('a', '2026-02-20'), mk('b', '2026-02-01'), mk('c', '2026-02-03'), mk('d', '2026-02-02', false)];
    const g = groupBills(bills, '2026-02-02');
    expect(g.soon.map(b => b.billId)).toEqual(['b', 'c']);
    expect(g.later.map(b => b.billId)).toEqual(['a']);
    expect(g.paused.map(b => b.billId)).toEqual(['d']);
    expect(billsDueCount(bills, '2026-02-02')).toBe(1);
  });
  it('labels', () => {
    expect(repeatLabel('NONE', 1)).toBe('One time');
    expect(repeatLabel('MONTHLY', 1)).toBe('Every month');
    expect(repeatLabel('WEEKLY', 2)).toBe('Every 2 weeks');
  });
});

const bill = (o: Partial<Bill> = {}): Bill => ({
  billId: 'B1', name: 'Electricity', category: 'Bills', amountPaise: 123450, amountVaries: false, repeat: 'MONTHLY', interval: 1,
  dueDate: '2026-03-05', remindTime: '09:00', remindBeforeDays: [1], defaultSpace: 'PERSONAL', notes: '', active: true, ...o,
});

describe('ics', () => {
  it('escapes text and strips control characters', () => {
    expect(escapeText('a,b;c\\d\ne\u0007')).toBe('a\\,b\\;c\\\\d\\ne');
  });
  it('folds at 75 octets without splitting characters', () => {
    const line = 'SUMMARY:' + '₹'.repeat(60);
    const folded = fold(line).split('\r\n');
    expect(folded.length).toBeGreaterThan(1);
    const enc = new TextEncoder();
    for (const l of folded) expect(enc.encode(l).length).toBeLessThanOrEqual(75);
    expect(folded.map((l, i) => (i ? l.slice(1) : l)).join('')).toBe(line);
    expect(fold('short')).toBe('short');
  });
  it('recurrence rules', () => {
    expect(rrule(bill({ repeat: 'NONE' }))).toBeNull();
    expect(rrule(bill({ repeat: 'DAILY', interval: 30 }))).toBe('RRULE:FREQ=DAILY;INTERVAL=30');
    expect(rrule(bill({ repeat: 'WEEKLY' }))).toBe('RRULE:FREQ=WEEKLY');
    expect(rrule(bill({ dueDate: '2026-03-05' }))).toBe('RRULE:FREQ=MONTHLY;BYMONTHDAY=5');
    expect(rrule(bill({ dueDate: '2026-01-31', interval: 3 }))).toBe('RRULE:FREQ=MONTHLY;INTERVAL=3;BYMONTHDAY=28,29,30,31;BYSETPOS=-1');
    expect(rrule(bill({ dueDate: '2026-01-30' }))).toBe('RRULE:FREQ=MONTHLY;BYMONTHDAY=28,29,30;BYSETPOS=-1');
    expect(rrule(bill({ repeat: 'YEARLY', dueDate: '2028-02-29' }))).toContain('BYMONTHDAY=28,29;BYSETPOS=-1');
    expect(rrule(bill({ repeat: 'YEARLY', dueDate: '2026-12-31' }))).toBe('RRULE:FREQ=YEARLY');
  });
  it('alarm offsets', () => {
    expect(alarmTrigger('09:00', 0)).toBe('P0DT9H0M');
    expect(alarmTrigger('09:00', 1)).toBe('-P0DT15H0M');
    expect(alarmTrigger('18:30', 2)).toBe('-P1DT5H30M');
  });
  it('builds a valid calendar', () => {
    const s = buildIcs([bill(), bill({ billId: 'B2', name: 'Old', active: false })], new Date('2026-02-01T10:20:30Z'));
    expect(s.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(s.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(s).not.toMatch(/[^\r]\n/);
    expect(s.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(s).toContain('UID:B1@spliter');
    expect(s).toContain('DTSTAMP:20260201T102030Z');
    expect(s).toContain('DTSTART;VALUE=DATE:20260305');
    expect(s).toContain('DTEND;VALUE=DATE:20260306');
    expect(s).toContain('SUMMARY:Electricity (₹1234.50)');
    expect(s).toContain('TRIGGER:-P0DT15H0M');
    expect(s).toContain('RRULE:FREQ=MONTHLY;BYMONTHDAY=5');
  });
  it('shows "amount varies"', () => {
    expect(buildIcs([bill({ amountVaries: true })])).toContain('SUMMARY:Electricity (amount varies)');
  });
});
