// @vitest-environment jsdom
import { eventPermissions } from './SessionPermissions.js';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { ShellEventPicker } from './ShellEventPicker.js';

it('hides archived events by default, reveals them on demand, and keeps the selected archive visible', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  const root = createRoot(host);
  const events = [
    { id: 'active', name: 'Aktuell', status: 'open' as const },
    { id: 'archive', name: 'Vorjahr', status: 'archived' as const },
  ];
  const changed = vi.fn();
  const render = (activeEvent: string) => (
    <ShellEventPicker
      events={events}
      activeEvent={activeEvent}
      canAdmin
      onEventChange={changed}
    />
  );
  await act(async () => root.render(render('active')));
  expect(host.querySelector('option[value="archive"]')).toBeNull();
  await act(async () => host.querySelector('button')!.click());
  expect(host.querySelector('option[value="archive"]')?.textContent).toContain(
    '(Archiviert)',
  );
  await act(async () => {
    const field = host.querySelector('select')!;
    field.value = 'archive';
    field.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(changed).toHaveBeenCalledWith('archive');
  await act(async () => root.render(render('archive')));
  await act(async () => host.querySelector('button')!.click());
  expect(host.querySelector('option[value="archive"]')).not.toBeNull();
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

it('keeps archived entry reads and removes mutation permissions', () => {
  expect(
    eventPermissions(['role:admin', 'entry:read', 'entry:write'], true),
  ).toEqual(['role:admin', 'entry:read']);
});

it('keeps payment permissions on archived events because accounting continues (#280, #285)', () => {
  expect(
    eventPermissions(
      ['entry:write', 'payment:write', 'payment:refund', 'event:write'],
      true,
    ),
  ).toEqual(['payment:write', 'payment:refund']);
});
