/**
 * `HelpTip` (AGENT_BUILD_SPEC.md §15.2/§15.5): a small, keyboard-accessible toggle that shows a
 * one-line explanation inline and deep-links to the full `/help/:topic` page. Never blocks core
 * content — it is purely additive and starts collapsed.
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { findHelpTopic } from '@/features/help/helpTopics';

export function HelpTip({ topic }: { topic: string }) {
  const [open, setOpen] = useState(false);
  const info = findHelpTopic(topic);
  if (!info) return null;

  return (
    <span>
      <button type="button" aria-expanded={open} aria-controls={`helptip-${topic}`} onClick={() => setOpen((o) => !o)}>
        <span aria-hidden="true">?</span>
        <span className="sr-only">Help: {info.title}</span>
      </button>
      {open && (
        <span id={`helptip-${topic}`} role="note">
          {info.body} <Link to={`/help/${info.slug}`}>More</Link>
        </span>
      )}
    </span>
  );
}
