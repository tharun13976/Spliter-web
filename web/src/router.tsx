import { useEffect, useState, type MouseEvent, type ReactNode } from 'react';

interface Loc { path: string; search: string }
const read = (): Loc => ({ path: location.pathname, search: location.search });

export function navigate(to: string, replace = false) {
  if (replace) history.replaceState(null, '', to); else history.pushState(null, '', to);
  window.dispatchEvent(new Event('spliter:nav'));
  window.scrollTo(0, 0);
}

export function useRoute(): Loc {
  const [loc, setLoc] = useState(read);
  useEffect(() => {
    const f = () => setLoc(read());
    window.addEventListener('popstate', f);
    window.addEventListener('spliter:nav', f);
    return () => { window.removeEventListener('popstate', f); window.removeEventListener('spliter:nav', f); };
  }, []);
  return loc;
}

export function Link({ to, children, className }: { to: string; children: ReactNode; className?: string }) {
  const go = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    navigate(to);
  };
  return <a href={to} onClick={go} className={className}>{children}</a>;
}
