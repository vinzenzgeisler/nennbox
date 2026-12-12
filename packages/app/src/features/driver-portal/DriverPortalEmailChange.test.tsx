// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DriverPortalEmailChange } from './DriverPortalEmailChange.js';
import { PortalLocaleProvider } from './PortalLocale.js';

let root: Root;
let container: HTMLDivElement;
const fetchMock = vi.fn<typeof fetch>();
const changed = vi.fn();
const stepUp = vi.fn();
const close = vi.fn();
beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', fetchMock);
  vi.clearAllMocks();
  fetchMock.mockResolvedValue(new Response(JSON.stringify({ sent: true })));
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root.render(
      <PortalLocaleProvider locale="de">
        <DriverPortalEmailChange
          onChanged={changed}
          onClose={close}
          onStepUp={stepUp}
        />
      </PortalLocaleProvider>,
    ),
  );
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});
const type = async (label: string, value: string) => {
  const input = document.querySelector<HTMLInputElement>(
    `input[aria-label="${label}"]`,
  )!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
};
const press = async (label: string) => {
  const button = [...document.querySelectorAll('button')].find(
    (item) => item.textContent === label,
  )!;
  await act(async () => button.click());
};
it('has one primary action and never changes the address before confirmation', async () => {
  expect(
    document.querySelectorAll(
      'dialog .nb-primary.driver-portal-dialog-primary',
    ),
  ).toHaveLength(1);
  await type('Neue E-Mail-Adresse', 'new@example.test');
  await press('Code an neue Adresse schicken');
  expect(fetchMock).toHaveBeenLastCalledWith(
    '/public/driver-portal/email-change/request',
    expect.objectContaining({
      body: JSON.stringify({ email: 'new@example.test', locale: 'de' }),
    }),
  );
  expect(changed).not.toHaveBeenCalled();
  expect(
    document.querySelectorAll(
      'dialog .nb-primary.driver-portal-dialog-primary',
    ),
  ).toHaveLength(1);
  await type('6-stelliger Code', '123456');
  fetchMock.mockResolvedValueOnce(
    new Response(JSON.stringify({ confirmed: false })),
  );
  await press('Adresse bestätigen');
  expect(changed).not.toHaveBeenCalled();
  expect(document.body.textContent).toContain('Das hat nicht geklappt');
  expect(document.body.textContent).toContain('Noch höchstens 4 Versuche');
  expect(document.body.textContent).not.toContain(
    'Wir schicken einen Bestätigungscode',
  );
  expect(document.body.textContent).not.toContain('Prüfe das Postfach');
  fetchMock.mockResolvedValueOnce(
    new Response(JSON.stringify({ confirmed: true })),
  );
  await press('Adresse bestätigen');
  expect(changed).toHaveBeenCalledOnce();
});
it('returns to step-up when server rejects an expired grant', async () => {
  await type('Neue E-Mail-Adresse', 'new@example.test');
  fetchMock.mockResolvedValueOnce(new Response('{}', { status: 403 }));
  await press('Code an neue Adresse schicken');
  expect(close).toHaveBeenCalledOnce();
  expect(stepUp).toHaveBeenCalledOnce();
  expect(changed).not.toHaveBeenCalled();
});

it('replaces the address hint with an error when sending fails', async () => {
  expect(document.body.textContent).toContain(
    'Wir schicken einen Bestätigungscode',
  );
  await type('Neue E-Mail-Adresse', 'new@example.test');
  fetchMock.mockRejectedValueOnce(new Error('offline'));
  await press('Code an neue Adresse schicken');
  expect(document.body.textContent).toContain('Das hat nicht geklappt');
  expect(document.body.textContent).not.toContain(
    'Wir schicken einen Bestätigungscode',
  );
  await press('Code an neue Adresse schicken');
  expect(document.body.textContent).not.toContain('Das hat nicht geklappt');
  expect(document.body.textContent).toContain('Prüfe das Postfach');
});
