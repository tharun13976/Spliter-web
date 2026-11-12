import { Link } from '../router.tsx';
import { HELP } from './helpTopics.ts';

export function HelpPage({ topic }: { topic: string }) {
  const h = HELP[topic];
  if (!h) {
    return (
      <>
        <h1>Help</h1>
        <p className="muted">That help topic doesn’t exist.</p>
        <ul className="plain">
          {Object.entries(HELP).map(([k, t]) => <li key={k}><Link to={`/help/${k}`}>{t.title}</Link></li>)}
        </ul>
      </>
    );
  }
  return (
    <>
      <h1>{h.title}</h1>
      <section className="card"><p>{h.body}</p><p>{h.more}</p></section>
      <p><Link to="/">Back to Home</Link></p>
    </>
  );
}
