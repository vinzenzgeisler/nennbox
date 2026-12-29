import { ErrorBoundary } from '@nennbox/ui';
import { SystemPage } from './features/remote/SystemPage.js';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import { selectAuthClient } from './auth.js';
import { PwaPrompts } from './pwa/PwaPrompts.js';
import { registerServiceWorker } from './pwa/serviceWorker.js';
import '@nennbox/ui/base.css';
import '@nennbox/ui/components.css';

// The deployment decides the sign-in transport before anything renders.
void selectAuthClient().then(() =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary fallback={<SystemPage code="500" />}>
        <App />
      </ErrorBoundary>
      <PwaPrompts />
    </StrictMode>,
  ),
);

registerServiceWorker();
