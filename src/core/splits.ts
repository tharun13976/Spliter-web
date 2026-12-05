/**
 * Split-form helpers built on top of `money.ts` (AGENT_BUILD_SPEC.md §9.3): turning a chosen split
 * type + member list into starting values, validating what the person typed before Save is enabled,
 * and the live per-person paise preview. Calculation itself stays in `money.ts`; this module is the
 * thin layer the Add/Edit expense form talks to. Framework-free by design (no React here).
 */
import { shares, type SplitType } from './money';

export { type SplitType } from './money';

/** Sensible starting values when a person switches split type, before they type anything custom. */
export function defaultSplitValues(type: SplitType, memberIds: string[], totalPaise: number): Record<string, number> {
  const out: Record<string, number> = {};
  if (memberIds.length === 0) return out;
  if (type === 'EQUAL') return out; // EQUAL has no editable values; shares() computes them
  if (type === 'EXACT') {
    const base = Math.floor(totalPaise / memberIds.length);
    const rem = totalPaise - base * memberIds.length;
    memberIds.forEach((id, i) => { out[id] = base + (i < rem ? 1 : 0); });
    return out;
  }
  if (type === 'PERCENT') {
    const base = Math.floor(10_000 / memberIds.length);
    const rem = 10_000 - base * memberIds.length;
    memberIds.forEach((id, i) => { out[id] = base + (i < rem ? 1 : 0); });
    return out;
  }
  // SHARES: one weight each by default.
  memberIds.forEach((id) => { out[id] = 1; });
  return out;
}

/** The exact per-person paise preview for the current type/values; always sums to `totalPaise`. */
export const splitPreview = (totalPaise: number, memberIds: string[], type: SplitType, values: Record<string, number>) =>
  shares(totalPaise, memberIds, type, values);

/** null = the current split is valid and Save may be enabled. */
export function splitProblem(totalPaise: number, memberIds: string[], type: SplitType, values: Record<string, number>): string | null {
  if (memberIds.length === 0) return 'Pick at least one person to split with';
  if (type === 'EQUAL') return null;
  if (type === 'EXACT') {
    const sum = memberIds.reduce((a, id) => a + (values[id] ?? 0), 0);
    if (memberIds.some((id) => (values[id] ?? 0) < 1)) return 'Every share must be at least ₹0.01';
    if (sum !== totalPaise) return "The amounts don't add up to the total yet";
    return null;
  }
  if (type === 'PERCENT') {
    const sum = memberIds.reduce((a, id) => a + (values[id] ?? 0), 0);
    if (sum !== 10_000) return 'Percentages must add up to 100%';
    return null;
  }
  // SHARES
  if (memberIds.some((id) => !(values[id] ?? 0) || (values[id] ?? 0) < 1)) return 'Every share must be a positive whole number';
  return null;
}
