import { Link, useNavigate } from 'react-router-dom';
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
    <main>
      <h1>Welcome to Spliter</h1>
      <nav>
        <Link to="/sign-in">Sign in</Link>
        <Link to="/sign-up">Create an account</Link>
        {/* Entry point gated by the createGroup flag (AGENT_BUILD_SPEC.md / FEATURE_FLAGS.md). */}
        {FEATURE_FLAGS.createGroup && <Link to="/create-group">Create a group</Link>}
        <Link to="/restore">Restore from backup</Link>
        <button type="button" onClick={tryDemo}>Try the demo</button>
      </nav>
      <p>The demo uses a sample group with fake people and resets as soon as you leave it — nothing is sent anywhere.</p>
    </main>
  );
}
