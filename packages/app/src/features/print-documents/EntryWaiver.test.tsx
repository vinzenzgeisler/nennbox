import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import type { EntryResponse } from '@nennbox/contracts';
import { SessionPermissions } from '../shell/SessionPermissions.js';
import { EntryWaiver } from './EntryWaiver.js';
it('offers receipt changes to inspection permission, never write-only users', () => {
  const render = (permissions: string[]) =>
    renderToStaticMarkup(
      <SessionPermissions.Provider value={permissions}>
        <EntryWaiver
          entry={
            {
              id: 'entry',
              eventId: 'event',
              waiverReceived: false,
            } as EntryResponse
          }
          onUpdated={() => undefined}
        />
      </SessionPermissions.Provider>,
    );
  expect(render(['entry:inspect'])).toContain('type="checkbox"');
  expect(render(['entry:write'])).not.toContain('type="checkbox"');
});
