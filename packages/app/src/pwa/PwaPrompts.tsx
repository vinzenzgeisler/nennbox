import { useEffect, useState } from 'react';
import { Button, useCompactTouch } from '@nennbox/ui';
import {
  dismissInstallHint,
  installHintDismissed,
  installHintMode,
  isIosSafari,
  isStandalone,
} from './installHint.js';
import { applyUpdate, subscribeToUpdate } from './serviceWorker.js';
import './pwa.css';

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
}

/** Update offer ("Neu laden") and the dismissible install hint on phones. */
export function PwaPrompts() {
  const phone = useCompactTouch();
  const [update, setUpdate] = useState(false);
  const [installEvent, setInstallEvent] = useState<InstallPromptEvent | null>(
    null,
  );
  const [dismissed, setDismissed] = useState(() => installHintDismissed());
  useEffect(() => subscribeToUpdate(setUpdate), []);
  useEffect(() => {
    const capture = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as InstallPromptEvent);
    };
    const installed = () => setInstallEvent(null);
    window.addEventListener('beforeinstallprompt', capture);
    window.addEventListener('appinstalled', installed);
    return () => {
      window.removeEventListener('beforeinstallprompt', capture);
      window.removeEventListener('appinstalled', installed);
    };
  }, []);
  const mode = installHintMode({
    phone,
    standalone: isStandalone(),
    dismissed,
    pathname: window.location.pathname,
    promptAvailable: installEvent !== null,
    iosSafari: isIosSafari(),
  });
  const dismiss = () => {
    dismissInstallHint();
    setDismissed(true);
  };
  if (!update && mode === null) return null;
  return (
    <div className="nb-pwa-prompts" role="region" aria-label="App">
      {update && (
        <div className="nb-pwa-card" role="status">
          <span>Eine neue Version von NENNBOX ist verfügbar.</span>
          <Button size={48} onClick={applyUpdate}>
            Neu laden
          </Button>
        </div>
      )}
      {!update && mode !== null && (
        <div className="nb-pwa-card" data-install-hint={mode}>
          <span>
            {mode === 'ios'
              ? 'NENNBOX als App nutzen: Tippe auf „Teilen“ und wähle „Zum Home-Bildschirm“.'
              : 'NENNBOX als App auf dem Home-Bildschirm nutzen.'}
          </span>
          {mode === 'prompt' && (
            <Button
              size={48}
              onClick={() => {
                const event = installEvent;
                setInstallEvent(null);
                void event?.prompt().catch(() => undefined);
              }}
            >
              Installieren
            </Button>
          )}
          <Button size={48} variant="secondary" onClick={dismiss}>
            Nicht jetzt
          </Button>
        </div>
      )}
    </div>
  );
}
