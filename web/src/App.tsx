import { useEffect } from 'react';
import { RouterProvider } from 'react-router-dom';
import { router } from './router';
import { ErrorBoundary } from '@/ui/ErrorBoundary';
import { useSessionStore } from '@/store/session';
import { useCurrentBackendStore } from '@/store/currentBackend';
import { useSpacesStore } from '@/store/spaces';
import { useConsentStore } from '@/store/consent';

export default function App() {
  useEffect(() => {
    // Rehydrate persisted stores from IndexedDB once on boot (AGENT_BUILD_SPEC.md §3.2).
    useSessionStore.getState().hydrate();
    useCurrentBackendStore.getState().hydrate();
    useSpacesStore.getState().hydrate();
    useConsentStore.getState().hydrate();
  }, []);

  return (
    <ErrorBoundary>
      <RouterProvider router={router} />
    </ErrorBoundary>
  );
}
