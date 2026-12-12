import { useCallback, useContext, useEffect, useState } from 'react';
import { MobileShellContext } from '../shell/MobileShellContext.js';

/** Local drill-down history preserves the shell's URL and history state. */
export function useAnalysisNavigation(
  parameter: 'overviewAnalysis' | 'paymentAnalysis',
  eventId: string,
) {
  const { setPage } = useContext(MobileShellContext);
  const value = eventId || 'open';
  const read = useCallback(
    () => new URLSearchParams(window.location.search).get(parameter) === value,
    [parameter, value],
  );
  const [open, setOpen] = useState(read);
  useEffect(() => {
    const restore = () => setOpen(read());
    restore();
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, [read]);

  const show = () => {
    if (read()) return;
    const url = new URL(window.location.href);
    url.searchParams.set(parameter, value);
    window.history.pushState(
      { ...window.history.state, nbAnalysisOrigin: parameter + ':' + value },
      '',
      url,
    );
    setOpen(true);
  };
  const back = useCallback(() => {
    if (
      read() &&
      window.history.state?.nbAnalysisOrigin === parameter + ':' + value
    ) {
      window.history.back();
    } else {
      // A directly loaded analysis must not send Back to an unrelated website.
      const url = new URL(window.location.href);
      url.searchParams.delete(parameter);
      window.history.replaceState(window.history.state, '', url);
      setOpen(false);
    }
  }, [parameter, value, read]);
  useEffect(() => {
    if (!open) return;
    setPage?.({ title: 'Auswertung', onBack: back });
    return () => setPage?.(null);
  }, [open, back, setPage]);
  return { open, show, back, hasShellHeader: Boolean(setPage) };
}
