import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { configureAuthClient } from '../../src/auth.js';
import { PrintDocuments } from '../../src/features/print-documents/PrintDocuments.js';
import { PrintSettingsEditor } from '../../src/features/print-documents/PrintSettingsEditor.js';
import { EntryWaiver } from '../../src/features/print-documents/EntryWaiver.js';
import { RuntimeCapabilities } from '../../src/features/shell/RuntimeCapabilities.js';
import { SessionPermissions } from '../../src/features/shell/SessionPermissions.js';
import { AdminEntryFilters } from '../../src/features/entries/AdminEntryFilters.js';
import { initialQuery } from '../../src/features/entries/AdminEntriesModel.js';
import type { EntryResponse as Entry } from '@nennbox/contracts';
import '@nennbox/ui/tokens.css';
import '@nennbox/ui/base.css';
import '@nennbox/ui/components.css';
import '@nennbox/ui/app-tokens.css';

configureAuthClient({
  restoreAdminSession: async () => 'ready',
  signIn: async () => {},
  signOut: async () => {},
  getAdminIdentity: () => null,
  adminFetch: (input, init) => fetch(input, init),
});
function Harness() {
  const [entry, setEntry] = useState({
    id: '11111111-1111-4111-8111-111111111111',
    eventId: '22222222-2222-4222-8222-222222222222',
    acceptanceStatus: 'accepted',
    verificationStatus: 'verified',
    waiverReceived: false,
    createdAt: '2026-01-01T00:00:00Z',
  } as Entry);
  const [filters, setFilters] = useState({
    ...initialQuery,
    search: 'Thomas Berger',
  });
  const permissions = new URLSearchParams(location.search).has('readOnly')
    ? []
    : ['entry:print', 'entry:write', 'entry:inspect', 'event:write'];
  return (
    <RuntimeCapabilities.Provider value={['documents.print']}>
      <SessionPermissions.Provider value={permissions}>
        <main
          className="nb-app-design"
          style={{ padding: 32, maxWidth: 1200, margin: 'auto' }}
        >
          <h1>Historischer Bergpreis 2027 · Ausdrucke</h1>
          <AdminEntryFilters
            draft={filters}
            setDraft={setFilters}
            changeSort={() => {}}
            classes={[]}
          />
          <PrintDocuments
            eventId={entry.eventId}
            filters={filters}
            selectedIds={[entry.id]}
          />
          {permissions.includes('event:write') && (
            <PrintSettingsEditor eventId={entry.eventId} />
          )}
          <h2>Thomas Berger · Unterlagen</h2>
          <EntryWaiver entry={entry} onUpdated={setEntry} />
          <PrintDocuments eventId={entry.eventId} entryId={entry.id} />
        </main>
      </SessionPermissions.Provider>
    </RuntimeCapabilities.Provider>
  );
}
createRoot(document.getElementById('root')!).render(<Harness />);
