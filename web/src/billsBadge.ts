import { useEffect, useState } from 'react';

/** Number of bills due today or overdue, shared between screens (Home, Bills) and the tab bar. */
let count = 0;
const listeners = new Set<() => void>();

export function setBillsDue(n: number | undefined): void {
  const next = Math.max(0, Math.floor(n ?? 0));
  if (next === count) return;
  count = next;
  listeners.forEach(l => l());
}

export function useBillsDue(): number {
  const [n, setN] = useState(count);
  useEffect(() => {
    const l = () => setN(count);
    listeners.add(l);
    l();
    return () => { listeners.delete(l); };
  }, []);
  return n;
}
