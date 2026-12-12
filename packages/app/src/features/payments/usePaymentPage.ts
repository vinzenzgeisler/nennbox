import { useCallback, useContext, useEffect, useRef } from 'react';
import { MobileShellContext } from '../shell/MobileShellContext.js';

/** Subpages share the shell header and a real browser-history entry. */
export function usePaymentPage(
  compact: boolean,
  title: string | null,
  onBack: () => void,
) {
  const { setPage } = useContext(MobileShellContext);
  const back = useRef(onBack);
  const closing = useRef(false);
  useEffect(() => {
    back.current = onBack;
  });
  const close = useCallback(() => {
    if (history.state?.nbPaymentPage) {
      closing.current = true;
      history.back();
    } else back.current();
  }, []);
  useEffect(() => {
    if (!compact || !title) return;
    setPage?.({ title, onBack: close });
    return () => setPage?.(null);
  }, [compact, title, setPage, close]);
  useEffect(() => {
    if (!compact || !title) return;
    const previous = history.state;
    history.pushState({ ...previous, nbPaymentPage: title }, '');
    const pop = () => {
      if (!history.state?.nbPaymentPage) {
        closing.current = false;
        back.current();
      } else if (closing.current) {
        // A dismissed sheet can retain its entry briefly while it settles.
        history.back();
      }
    };
    window.addEventListener('popstate', pop);
    return () => {
      closing.current = false;
      window.removeEventListener('popstate', pop);
      if (history.state?.nbPaymentPage === title)
        history.replaceState(previous, '');
    };
  }, [compact, title]);
}
