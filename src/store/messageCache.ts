/**
 * Parsed payment-message fields and marks (AGENT_BUILD_SPEC.md §3.2, §10.2). Only parsed fields are
 * retained, never the original bank message text or screenshot bytes. Capped to 300 items / 90 days.
 */
import { dbDelete, dbGet, dbGetAll, dbSet, pruneMessages } from './database';

export type MessageDirection = 'OUT' | 'IN';
export type MessageStatus = 'TO_REVIEW' | 'ADDED' | 'SKIPPED';

export interface ParsedMessage {
  id: string;
  createdAt: number;
  direction: MessageDirection;
  amountPaise: number;
  counterparty?: string;
  reference?: string;
  date?: string;
  source: 'PASTE' | 'SCREENSHOT_SCAN';
  status: MessageStatus;
  /** Set once an "Added" mark stores the destination and returned transaction id. */
  addedTo?: { backendId: string; groupId: string; transactionId: string };
}

export async function addMessage(msg: ParsedMessage): Promise<void> {
  await dbSet('messages', msg.id, msg);
  await pruneMessages();
}

export async function updateMessage(id: string, patch: Partial<ParsedMessage>): Promise<void> {
  const existing = await dbGet<ParsedMessage>('messages', id);
  if (!existing) return;
  await dbSet('messages', id, { ...existing, ...patch });
}

export async function removeMessage(id: string): Promise<void> {
  await dbDelete('messages', id);
}

export async function listMessages(): Promise<ParsedMessage[]> {
  const all = await dbGetAll<ParsedMessage>('messages');
  return all.sort((a, b) => b.createdAt - a.createdAt);
}

/** Dedupe key: same reference, or same amount/direction within 10 minutes from different sources. */
export function isDuplicateMessage(candidate: ParsedMessage, existing: ParsedMessage[]): boolean {
  return existing.some(m => {
    if (candidate.reference && m.reference && candidate.reference === m.reference) return true;
    const closeInTime = Math.abs(m.createdAt - candidate.createdAt) <= 10 * 60_000;
    return closeInTime && m.amountPaise === candidate.amountPaise && m.direction === candidate.direction;
  });
}
