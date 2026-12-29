// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useShellRouteSelection } from './useShellRouteSelection.js';
let root: ReturnType<typeof createRoot>;
function Harness({
  revision,
  message,
}: {
  revision: number;
  message?: string;
}) {
  const state = useShellRouteSelection('entries', revision, message, 'race');
  return state.view;
}
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  root = createRoot(document.createElement('div'));
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});
it('does not replace a freshly opened detail with a simultaneous list revision', () => {
  history.replaceState(null, '', '/app/events/race/entries/entry-id');
  act(() => root.render(<Harness revision={0} />));
  act(() => root.render(<Harness revision={1} />));
  expect(location.pathname).toBe('/app/events/race/entries/entry-id');
});
it('opens the entry list for dashboard filters from another area', () => {
  history.replaceState(null, '', '/app/events/race/overview');
  act(() => root.render(<Harness revision={0} />));
  act(() => root.render(<Harness revision={1} />));
  expect(location.pathname).toBe('/app/events/race/entries');
});
it('opens the messages route for a new message seed', () => {
  history.replaceState(null, '', '/app/events/race/entries');
  act(() => root.render(<Harness revision={0} message="entry-id" />));
  expect(location.pathname).toBe('/app/events/race/messages');
});
