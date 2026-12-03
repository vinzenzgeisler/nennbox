import { useState } from 'react';
import { AppActions, AppButton, SelectField } from '@nennbox/ui';
import { useSessionPermission } from '../shell/SessionPermissions.js';
import type { EntryQuery } from '../entries/AdminEntriesModel.js';
import { PRINT_LABELS, type PrintKind } from './printApi.js';
import { PrintSettingsDialog } from './PrintSettingsDialog.js';
import { usePrintDocument } from './usePrintDocument.js';
import './print-documents.css';

export function PrintDocuments({
  eventId,
  filters,
  entryId,
}: {
  eventId: string;
  filters?: EntryQuery;
  entryId?: string;
}) {
  const canPrint = useSessionPermission('entry:print');
  const canConfigure = useSessionPermission('event:write');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [kind, setKind] = useState<PrintKind>('waiver_pdf');
  const [scope, setScope] = useState('filtered');
  const print = usePrintDocument(eventId);
  const unsupportedFilter =
    !entryId &&
    scope === 'filtered' &&
    (filters?.missingDocuments === 'true' ||
      filters?.paymentStatus === 'outstanding');
  if (!eventId || (!canPrint && (!canConfigure || entryId))) return null;
  return (
    <section className="nb-print-documents" aria-label="Ausdrucke">
      <AppActions>
        {canPrint && (
          <>
            <SelectField
              label="Dokument"
              value={kind}
              disabled={print.busy}
              onChange={(event) => setKind(event.target.value as PrintKind)}
            >
              {Object.entries(PRINT_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </SelectField>
            {!entryId && (
              <SelectField
                label="Druckumfang"
                value={scope}
                disabled={print.busy}
                onChange={(event) => setScope(event.target.value)}
              >
                <option value="filtered">Aktuelle Filter</option>
                <option value="all">Alle Nennungen</option>
              </SelectField>
            )}
            <AppButton
              tone="secondary"
              disabled={print.busy || Boolean(unsupportedFilter)}
              onClick={() =>
                void print.create(
                  kind,
                  scope === 'filtered' ? filters : undefined,
                  entryId,
                )
              }
            >
              {print.busy ? 'PDF wird vorbereitet …' : 'PDF erstellen'}
            </AppButton>
          </>
        )}
        {canConfigure && !entryId && (
          <AppButton tone="ghost" onClick={() => setSettingsOpen(true)}>
            Druckeinstellungen
          </AppButton>
        )}
      </AppActions>
      {canPrint && unsupportedFilter && (
        <p role="status">
          Dieser Filter wird für Ausdrucke nicht unterstützt. Wähle alle
          Nennungen oder entferne den Filter.
        </p>
      )}
      {canPrint && print.job?.state === 'finished' && (
        <AppButton
          tone="secondary"
          disabled={print.busy}
          onClick={() => void print.download()}
        >
          {PRINT_LABELS[print.job.kind]} herunterladen
        </AppButton>
      )}
      {canPrint && print.job?.state === 'expired' && (
        <p role="status">Das PDF ist abgelaufen. Bitte erneut erstellen.</p>
      )}
      {canPrint && print.job?.state === 'unknown' && (
        <AppButton onClick={print.retryStatus}>Status erneut prüfen</AppButton>
      )}
      {canPrint && print.busy && (
        <p role="status">
          Das PDF wird vorbereitet. Der Download erscheint hier.
        </p>
      )}
      {canPrint && print.error && <p role="alert">{print.error}</p>}
      {canConfigure && settingsOpen && (
        <PrintSettingsDialog
          eventId={eventId}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </section>
  );
}
