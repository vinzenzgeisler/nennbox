// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { ParticipantMemoryPage } from './ParticipantMemoryPage.js';

it('uses the club identity and logo instead of a product name in the memory header', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('{}', { status: 404 })),
  );
  history.replaceState(null, '', '/participant-memory');
  const container = document.createElement('div');
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        <ParticipantMemoryPage
          organizationId="club"
          organizationName="MSC Bergland"
          organizationLogo="/club-logo.svg"
        />,
      ),
    );
    const identity = container.querySelector('.nb-participant-identity')!;
    expect(identity.textContent).toBe('MSC Bergland');
    expect(identity.querySelector('img')!.getAttribute('src')).toBe(
      '/club-logo.svg',
    );
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});
