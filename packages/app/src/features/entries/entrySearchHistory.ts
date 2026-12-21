/** Only our synthetic search-entry traversal must leave a pending filter draft alone. */
const dismissals = new WeakSet<Event>();
let pendingBack: Promise<void> | null = null;

export const isEntrySearchDismissal = (event: Event) => dismissals.has(event);
export const entrySearchBackSettled = () => pendingBack ?? Promise.resolve();

export function preserveEntrySearch(event: Event, href: string) {
  dismissals.add(event);
  window.history.replaceState(window.history.state, '', href);
}

/** A new search waits for the actual traversal, not a guessed delay. */
export function popEntrySearch(href: string) {
  let complete!: () => void;
  pendingBack = new Promise<void>((resolve) => {
    complete = resolve;
  });
  const preserve = (event: PopStateEvent) => {
    window.removeEventListener('popstate', preserve, true);
    preserveEntrySearch(event, href);
    pendingBack = null;
    complete();
  };
  window.addEventListener('popstate', preserve, true);
  window.history.back();
}
