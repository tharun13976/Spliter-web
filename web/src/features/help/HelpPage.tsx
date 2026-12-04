/**
 * `/help/:topic` (AGENT_BUILD_SPEC.md §5.2/§15.5): a public, keyboard-accessible page per topic, plus
 * an index when no topic (or an unknown one) is given.
 */
import { Link, useParams } from 'react-router-dom';
import { HELP_TOPICS, findHelpTopic } from './helpTopics';

export default function HelpPage() {
  const { topic } = useParams();
  const found = findHelpTopic(topic);

  if (!topic || !found) {
    return (
      <main>
        <h1>Help</h1>
        <ul>
          {HELP_TOPICS.map((t) => (
            <li key={t.slug}><Link to={`/help/${t.slug}`}>{t.title}</Link></li>
          ))}
        </ul>
      </main>
    );
  }

  return (
    <main>
      <h1>{found.title}</h1>
      <p>{found.body}</p>
      <p><Link to="/help">Back to Help</Link></p>
    </main>
  );
}
