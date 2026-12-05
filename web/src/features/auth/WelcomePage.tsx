import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, BookOpen, KeyRound, UserPlus } from 'lucide-react';
import { FEATURE_FLAGS } from '@/config/featureFlags';
import { startDemo } from '@/features/demo';

/** Welcome actions per AGENT_BUILD_SPEC.md §6.1: create, join, sign in, restore, demo. */
export default function WelcomePage() {
  const navigate = useNavigate();

  async function tryDemo() {
    await startDemo();
    navigate('/');
  }

  return (
    <main className="welcome-page">
      <div className="welcome-page__brand">
        <span className="welcome-page__brand-mark"><img className="brand-logo" src="/icons/logo.png" alt="" /></span>
        <span>Spliter</span>
      </div>
      <div className="welcome-page__layout">
        <section className="welcome-page__intro">
          <p className="eyebrow">GROUP MONEY, IN GOOD ORDER</p>
          <h1>Welcome to Spliter</h1>
          <p>{FEATURE_FLAGS.personalLedger ? 'Shared expenses, personal Ledger, and the balances between them.' : 'Shared expenses and the balances between you.'}</p>
          {FEATURE_FLAGS.personalLedger && (
            <div className="welcome-page__note">
              <BookOpen size={18} aria-hidden="true" />
              <span>Your personal Ledger stays separate from every group.</span>
            </div>
          )}
        </section>
        <nav className="welcome-actions" aria-label="Get started">
          <Link className="welcome-actions__primary" to="/sign-in">
            <KeyRound size={18} aria-hidden="true" />
            <span>Sign in</span>
            <ArrowRight size={18} aria-hidden="true" />
          </Link>
          <div className="welcome-actions__links">
            {FEATURE_FLAGS.createGroup && <Link to="/create-group"><UserPlus size={17} aria-hidden="true" />Create a group</Link>}
            <Link to="/join"><ArrowRight size={17} aria-hidden="true" />Join with an invitation</Link>
            <Link to="/sign-up"><UserPlus size={17} aria-hidden="true" />Create an account</Link>
            <Link to="/restore"><BookOpen size={17} aria-hidden="true" />Restore from backup</Link>
          </div>
          <button className="welcome-actions__demo" type="button" onClick={tryDemo}>Explore the demo <ArrowRight size={17} aria-hidden="true" /></button>
        </nav>
      </div>
      <p className="welcome-page__footnote">Demo uses sample data and resets when you exit. Nothing is sent anywhere.</p>
    </main>
  );
}
