import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App } from './App';
import { MenuBarBrief } from './features/menubar/MenuBarBrief';
import { applyTheme, useUi } from './lib/ui-store';
import { applyAppearance, useAppearance } from './lib/appearance-store';
import './styles.css';

// Before first paint: a transparent root on macOS lets the window's vibrancy
// show through the sidebar (see ui/styles.css, data-chrome).
if (window.daybreak.chrome.translucent) document.documentElement.dataset.chrome = 'translucent';
applyTheme(useUi.getState().theme);
applyAppearance(useAppearance.getState().appearance);

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false } },
});

// The menu bar popover loads the same bundle with ?surface=menubar.
const surface = new URLSearchParams(window.location.search).get('surface');
if (surface === 'menubar') document.documentElement.dataset.surface = 'menubar';

const root = document.getElementById('root');
if (!root) throw new Error('#root missing');

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      {surface === 'menubar' ? <MenuBarBrief /> : <App />}
    </QueryClientProvider>
  </StrictMode>,
);
