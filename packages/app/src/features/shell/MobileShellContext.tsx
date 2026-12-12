import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type RefObject,
} from 'react';

/**
 * What the phone shell offers to the view below it: the slot in the page
 * header for view-specific controls (the list menu) and a hook for the round
 * search button of the floating bar. Without a registered handler that button
 * opens „Suchen und springen“.
 */
export type MobileShellValue = {
  page?: { title: string; onBack: () => void } | null;
  setPage?: (page: { title: string; onBack: () => void } | null) => void;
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

/** State shared by the shell header, its portal slot and the current phone view. */
export function useMobileShellState(
  navigateTo: RefObject<(id: string) => void>,
  listSearch: RefObject<(() => void) | null>,
) {
  const [headerSlot, setHeaderSlot] = useState<HTMLElement | null>(null);
  const [page, setPage] = useState<NonNullable<
    MobileShellValue['page']
  > | null>(null);
  const value = useMemo(
    () => ({
      headerSlot,
      page,
      setPage,
      navigate: (id: string) => navigateTo.current(id),
      setSearch: (open: (() => void) | null) => {
        listSearch.current = open;
      },
    }),
    [headerSlot, page, navigateTo, listSearch],
  );
  return [value, setHeaderSlot] as const;
}
