import { createContext, useContext, useEffect } from 'react';

/**
 * What the phone shell offers to the view below it: the slot in the page
 * header for view-specific controls (the list menu) and a hook for the round
 * search button of the floating bar. Without a registered handler that button
 * opens „Suchen und springen“.
 */
export type MobileShellValue = {
  headerSlot: HTMLElement | null;
  setSearch: (open: (() => void) | null) => void;
  /** Goes to another main view, e.g. from the list menu to the messages. */
  navigate: (id: string) => void;
};

export const MobileShellContext = createContext<MobileShellValue>({
  headerSlot: null,
  setSearch: () => undefined,
  navigate: () => undefined,
});

/** A list claims the search button while it is mounted. */
export function useMobileSearch(open: (() => void) | null) {
  const { setSearch } = useContext(MobileShellContext);
  useEffect(() => {
    setSearch(open);
    return () => setSearch(null);
  }, [open, setSearch]);
}
