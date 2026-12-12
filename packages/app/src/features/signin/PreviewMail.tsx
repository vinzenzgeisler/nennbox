import { useEffect, useState } from 'react';
import { Button } from '@nennbox/ui';

/** Separate from the sign-in layout so mobile layout changes remain independent. */
export function PreviewBadge() {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void fetch('/auth/config', { cache: 'no-store', signal: controller.signal })
      .then((response) => response.json())
      .then((config) => setEnabled(config.previewMailbox === true))
      .catch(() => undefined);
    return () => controller.abort();
  }, []);
  return enabled ? (
    <p role="status">
      <strong>VORSCHAU</strong>
    </p>
  ) : null;
}

export function PreviewMailHint({
  ticket,
  onCode,
  disabled,
}: {
  ticket?: string | undefined;
  onCode?: (code: string) => void;
  disabled?: boolean;
}) {
  const [mail, setMail] = useState<{
    ticket?: string;
    code?: string;
    link?: string;
  }>({});
  useEffect(() => {
    if (!ticket) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let attempts = 0;
    const poll = async () => {
      try {
        const response = await fetch('/public/preview-mailbox', {
          method: 'POST',
          cache: 'no-store',
          signal: controller.signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ticket }),
        });
        if (response.status === 404) return;
        const value = response.ok ? await response.json() : {};
        if (controller.signal.aborted) return;
        if (value.code || value.link) {
          setMail({ ...value, ticket });
          return;
        }
      } catch {
        if (controller.signal.aborted) return;
      }
      if (++attempts < 60) timer = setTimeout(() => void poll(), 1000);
    };
    void poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [ticket]);
  if (mail.ticket !== ticket) return null;
  if (mail.code && onCode)
    return (
      <p role="status">
        Vorschau: Code {mail.code} ·{' '}
        <Button
          variant="text"
          disabled={disabled}
          onClick={() => onCode(mail.code!)}
        >
          übernehmen
        </Button>
      </p>
    );
  if (mail.link && mail.link.startsWith('/events/'))
    return (
      <p role="status">
        <a href={mail.link}>Vorschau: Link öffnen</a>
      </p>
    );
  return null;
}
