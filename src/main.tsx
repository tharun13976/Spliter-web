import React from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from './App';
import './styles.css';
import { applyTheme, getStoredAccent, getStoredTheme } from '@/store/preferences';

// Re-apply after mount in case computed custom-property values changed
// (the pre-paint inline script in index.html already set the dataset attrs
// synchronously to avoid a flash of incorrect theme).
applyTheme(getStoredTheme(), getStoredAccent());

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Cache last-good data and only refetch on explicit triggers
      // (pull-to-refresh, visibility resume after 60s) per AGENT_BUILD_SPEC.md §3.3.
      staleTime: 60_000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </React.StrictMode>,
);
