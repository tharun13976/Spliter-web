import type { MouseEvent, ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';

/** Goes back in history when there is something to go back to, otherwise to `fallback` (e.g. after a deep link or reload). */
export function BackLink({ fallback, children = 'Back' }: { fallback: string; children?: ReactNode }) {
  const navigate = useNavigate();
  function onClick(e: MouseEvent) {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) { e.preventDefault(); navigate(-1); }
  }
  return <Link to={fallback} onClick={onClick}>{children}</Link>;
}
