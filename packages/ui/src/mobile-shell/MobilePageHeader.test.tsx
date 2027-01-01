// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { MobilePageHeader } from './MobilePageHeader.js';
beforeAll(() => vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true));
afterAll(() => vi.unstubAllGlobals());
function render(props: Partial<Parameters<typeof MobilePageHeader>[0]>) {
  const host = document.createElement('div');
  act(() =>
    createRoot(host).render(<MobilePageHeader title="Übersicht" {...props} />),
  );
  return host;
}
it('puts the lead into the top bar and keeps the title out of extra rows', () => {
  const host = render({ lead: <button type="button">Event</button> });
  expect(
    host.querySelector('.nb-mheader-bar .nb-mheader-lead button'),
  ).not.toBeNull();
  expect(host.querySelector('.nb-mheader-large button')).toBeNull();
});
it('leaves the lead out when a back button takes the place', () => {
  const host = render({
    lead: <button type="button">Event</button>,
    onBack: () => undefined,
  });
  expect(host.querySelectorAll('.nb-mheader-lead button')).toHaveLength(1);
  expect(host.querySelector('.nb-mheader-back')).not.toBeNull();
});
