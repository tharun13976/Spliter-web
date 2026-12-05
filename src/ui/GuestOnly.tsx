import type { ReactNode } from 'react';
import { Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { useCurrentSession } from '@/features/auth/useSignedIn';

/**
 * Welcome / sign-in / sign-up only make sense when signed out: a signed-in visitor goes Home instead of
 * being asked for a backend address again. An invitation or an explicit "add account" state is allowed
 * through so joining a group on another backend still works.
 */
export function GuestOnly({ children }: { children: ReactNode }) {
  const { hydrated, session } = useCurrentSession();
  const [params] = useSearchParams();
  const state = useLocation().state as { invite?: string; addAccount?: boolean } | null;
  if (!hydrated) return null;
  if (session && !params.get('invite') && !state?.invite && !state?.addAccount) return <Navigate to="/" replace />;
  return <>{children}</>;
}
