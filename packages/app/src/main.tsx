import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import { selectAuthClient } from './auth.js';
import '@nennbox/ui/base.css';
import '@nennbox/ui/components.css';

// The deployment decides the sign-in transport before anything renders.
void selectAuthClient().then(() =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  ),
);
