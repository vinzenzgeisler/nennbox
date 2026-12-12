import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

type SheetState = readonly [boolean, (open: boolean) => void];

const ActionsSheet = createContext<SheetState | null>(null);

/** Lets the "Was fehlt" list open the same Aktionen sheet as the bottom bar. */
export function ActionsSheetProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const value = useMemo<SheetState>(() => [open, setOpen], [open]);
  return (
    <ActionsSheet.Provider value={value}>{children}</ActionsSheet.Provider>
  );
}

/** The shared sheet state, or a local one where no provider wraps the page. */
export function useActionsSheet(): SheetState {
  const shared = useContext(ActionsSheet);
  const local = useState(false);
  return shared ?? local;
}
