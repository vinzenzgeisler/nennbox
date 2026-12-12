// @vitest-environment jsdom
import { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useMessageDraft } from './useMessageDraft.js';
import type { MessageSeed } from './messageSeed.js';

const ids = [
  '10000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000002',
];
let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;
let state: ReturnType<typeof useMessageDraft>;
function Harness({ seed }: { seed: MessageSeed }) {
  const value = useMessageDraft('event', seed);
  useEffect(() => {
    state = value;
  }, [value]);
  return null;
}
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  sessionStorage.clear();
  host = document.createElement('div');
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});
function mount(seed: MessageSeed) {
  act(() => root.render(<Harness seed={seed} />));
}
it('prefills exactly the displayed or selected entry IDs', () => {
  mount({ entryIds: ids });
  expect(state.draft.filter.entryIds).toEqual(ids);
  expect(state.seedKept).toBe(false);
  expect(state.draft.subject).toBe('');
  expect(state.draft.body).toBe('');
});
it('keeps the existing single-entry prepared message', () => {
  mount({ entryId: ids[0]!, subject: 'Unterlagen', body: 'Bitte nachreichen' });
  expect(state.draft.filter.entryIds).toEqual([ids[0]]);
  expect(state.draft.body).toBe('Bitte nachreichen');
});
it('preserves unsent text and recipients and explains a conflicting seed', () => {
  sessionStorage.setItem(
    'nennbox:message-draft:event',
    JSON.stringify({
      filter: { entryIds: [ids[0]] },
      subject: 'Entwurf',
      body: 'Behalten',
    }),
  );
  mount({ entryIds: [ids[1]!] });
  expect(state.draft.filter.entryIds).toEqual([ids[0]]);
  expect(state.draft.body).toBe('Behalten');
  expect(state.seedKept).toBe(true);
});
it('replaces an empty saved selection when explicitly opened for displayed entries', () => {
  sessionStorage.setItem(
    'nennbox:message-draft:event',
    JSON.stringify({
      filter: { entryIds: [ids[0]] },
      subject: '',
      body: '',
    }),
  );
  mount({ entryIds: ids });
  expect(state.draft.filter.entryIds).toEqual(ids);
});
