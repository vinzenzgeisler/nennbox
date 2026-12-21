/** Only our synthetic search-entry traversal must leave a pending filter draft alone. */
const dismissals = new WeakSet<Event>();
let pendingBack: Promise<void> | null = null;
let currentHref: string | null = null;
let active = false;

export function trackEntrySearch(href: string) {
  active = true;
  rememberEntrySearchHref(href);
  return () => {
    active = false;
  };
}

/** Updated by the URL writer, after its debounced filter commit. */
export function rememberEntrySearchHref(href: string) {
  currentHref = href;
}

// Window-target popstate listeners may flush React effects before later listeners run.
export const isEntrySearchDismissal = (event: Event) =>
  active || pendingBack !== null || dismissals.has(event);
export const entrySearchBackSettled = () => pendingBack;

export function preserveEntrySearch(event: Event, href: string) {
  dismissals.add(event);
  window.history.replaceState(window.history.state, '', currentHref ?? href);
}

/** A new search waits for the actual traversal, not a guessed delay. */
export function popEntrySearch(href: string) {
  rememberEntrySearchHref(href);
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
