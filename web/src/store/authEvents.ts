/**
 * Tiny pub/sub so a `SpliterClient`'s `onSessionEnded` callback (fired on `SESSION_EXPIRED` /
 * `AUTH_REQUIRED`, see src/api/client.ts) can reach the shell without every call site needing a
 * router reference. AGENT_BUILD_SPEC.md §6.6: invalidate only the ended backend's session, keep every
 * other backend and route state untouched.
 */
type Listener = (backendId: string) => void;

const listeners = new Set<Listener>();

export function onSessionEnded(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function emitSessionEnded(backendId: string): void {
  listeners.forEach((fn) => fn(backendId));
}
