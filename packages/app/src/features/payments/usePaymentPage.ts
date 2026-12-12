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
  useEffect(() => {
    back.current = onBack;
  });
  const close = useCallback(() => {
    if (history.state?.nbPaymentPage) history.back();
    else back.current();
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
      if (!history.state?.nbPaymentPage) back.current();
    };
    window.addEventListener('popstate', pop);
    return () => {
      window.removeEventListener('popstate', pop);
      if (history.state?.nbPaymentPage === title)
        history.replaceState(previous, '');
    };
  }, [compact, title]);
}
