/**
 * `/ledger` entry point (AGENT_BUILD_SPEC.md §11.1/§19): finds the person's PERSONAL space among
 * their signed-in backends and sends them straight to it, or shows the setup card if none exists yet.
 * Never infers a Ledger from the currently open group — only from `MembershipRef.kind === 'PERSONAL'`.
 */
import { Navigate, Link } from 'react-router-dom';
import { LEDGER } from '@/core/categories';
import { useSessionStore } from '@/store/session';

export default function LedgerHome() {
  const sessions = useSessionStore((s) => s.sessions);
  const hydrated = useSessionStore((s) => s.hydrated);
  if (!hydrated) return null;

  for (const session of Object.values(sessions)) {
    const personal = session.memberships.find((m) => m.kind === 'PERSONAL');
    if (personal) return <Navigate to={`/ledger/${session.backendId}/${personal.groupId}`} replace />;
  }

  return (
    <main>
      <h1>{LEDGER}</h1>
      <p>Track your own income, expenses, budgets and bills — completely separate from any shared group.</p>
      <Link to="/ledger-setup"><button type="button">Set up my {LEDGER}</button></Link>
    </main>
  );
}
