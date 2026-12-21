import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useMobileSearch } from '../shell/MobileShellContext.js';

/** Inline search is not a modal: outside controls keep their original first-tap action. */
export function useMobileEntrySearch(onFinish: () => void) {
  const [searching, setSearching] = useState(false);
  const finishRef = useRef(onFinish);
  const id = useId();
  useEffect(() => {
    finishRef.current = onFinish;
  });
  const finish = useCallback(() => {
    if (
      document.activeElement instanceof HTMLElement &&
      document.activeElement.closest('.nb-number-search')
    )
      document.activeElement.blur();
    setSearching(false);
    finishRef.current();
  }, []);
  useMobileSearch(useCallback(() => setSearching((value) => !value), []));
  useEffect(() => {
    if (!searching) return;
    const previous = history.state;
    history.pushState({ ...previous, nbEntrySearch: id }, '');
    let popped = false;
    const pop = () => {
      popped = true;
      finish();
    };
    const outside = (event: MouseEvent) => {
      if (
        event.target instanceof Element &&
        !event.target.closest('.nb-number-search, .nb-float-search')
      )
        finish();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') finish();
    };
    document.addEventListener('click', outside, true);
    document.addEventListener('keydown', escape);
    window.addEventListener('popstate', pop);
    return () => {
      document.removeEventListener('click', outside, true);
      document.removeEventListener('keydown', escape);
      window.removeEventListener('popstate', pop);
      // A filter or a new sheet may own history now. Cleanup must not undo their navigation.
      if (!popped && history.state?.nbEntrySearch === id) {
        const state = { ...history.state };
        delete state.nbEntrySearch;
        history.replaceState(state, '');
      }
      finishRef.current();
    };
  }, [searching, id, finish]);
  return { searching, finish };
}
