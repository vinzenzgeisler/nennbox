import { useEffect, useState } from 'react';
import { z } from 'zod';
import { ticketRequest } from './ticketsApi.js';

export function useUnreadTickets(eventId: string, enabled: boolean) {
  const [result, setResult] = useState<{
    eventId: string;
    count: number | null;
  } | null>(null);
  useEffect(() => {
    if (!enabled || !eventId) return;
    let active = true;
    const controller = new AbortController();
    const refresh = () => {
      void ticketRequest(false, '/unread', { signal: controller.signal })
        .then((payload) => {
          const value = z
            .object({ count: z.number().int().nonnegative() })
            .parse(payload);
          if (active) setResult({ eventId, count: value.count });
        })
        .catch(() => {
          if (active) setResult({ eventId, count: null });
        });
    };
    refresh();
    const timer = window.setInterval(refresh, 60000);
    window.addEventListener('tickets-changed', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      active = false;
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener('tickets-changed', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [eventId, enabled]);
  return enabled && result?.eventId === eventId ? result.count : null;
}
