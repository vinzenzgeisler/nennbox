import { useEffect, useRef, useState } from 'react';
import type { ParticipantMemoryView } from '@nennbox/contracts';
import { loadMemoryOffer, MemoryError, memoryJson } from './memoryApi.js';

export function useMemoryLink(deleteMode: boolean, target: string | undefined) {
  const [token] = useState(() =>
    new URLSearchParams(location.hash.slice(1)).get('token'),
  );
  const attempted = useRef<number | null>(null);
  const redeemed = useRef(false);
  const [attempt, setAttempt] = useState(0);
  const [phase, setPhase] = useState<
    'loading' | 'ready' | 'invalid' | 'deleted' | 'error'
  >(deleteMode ? 'ready' : 'loading');
  const [authenticated, setAuthenticated] = useState(false);
  const [offer, setOffer] = useState<ParticipantMemoryView | null>(null);
  useEffect(() => {
    history.replaceState(
      history.state,
      '',
      location.pathname + location.search,
    );
    if (deleteMode || attempted.current === attempt) return;
    attempted.current = attempt;
    void (async () => {
      try {
        if (token && !redeemed.current) {
          await memoryJson('/redeem', { token });
          redeemed.current = true;
          setAuthenticated(true);
        }
        if (target) {
          try {
            setOffer(await loadMemoryOffer(target));
          } catch {
            /* No usable offer: identical neutral management surface. */
          }
        }
        setPhase('ready');
      } catch (error) {
        setPhase(
          error instanceof MemoryError && error.status === 404
            ? 'invalid'
            : 'error',
        );
      }
    })();
  }, [deleteMode, target, token, attempt]);

  const retry = () => {
    setPhase('loading');
    setAttempt((old) => old + 1);
  };
  return {
    token,
    phase,
    setPhase,
    authenticated,
    setAuthenticated,
    offer,
    setOffer,
    retry,
  };
}
