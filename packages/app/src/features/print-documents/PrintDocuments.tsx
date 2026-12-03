import { useState } from 'react';
import { AppActions, AppButton, FormDialog, SelectField } from '@nennbox/ui';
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
  selectedIds = [],
}: {
  eventId: string;
  filters?: EntryQuery;
  entryId?: string;
  selectedIds?: readonly string[];
}) {
  const canPrint = useSessionPermission('entry:print');
  const canConfigure = useSessionPermission('event:write');
  const [open, setOpen] = useState(false);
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
  const ready = print.job?.state === 'finished' && print.job.kind === kind;
  return (
    <section className="nb-print-documents" aria-label="Ausdrucke">
      <AppActions>
        {canPrint && (
          <AppButton
            tone="secondary"
            onClick={() => {
              setScope(selectedIds.length ? 'selection' : 'filtered');
              setOpen(true);
            }}
          >
            Drucken
          </AppButton>
        )}
        {canConfigure && !entryId && (
          <AppButton tone="ghost" onClick={() => setSettingsOpen(true)}>
            Druckeinstellungen
          </AppButton>
        )}
      </AppActions>
      {canPrint && open && (
        <FormDialog
          open
          title="Drucken"
          cancelLabel="Schließen"
          closeLabel="Dialog schließen"
          confirmLabel={ready ? 'Erneut erzeugen' : 'Erzeugen'}
          busy={print.busy}
          confirmDisabled={
            Boolean(unsupportedFilter) ||
            (scope === 'selection' && !selectedIds.length)
          }
          error={print.error}
          onClose={() => setOpen(false)}
          onConfirm={() =>
            void print.create(
              kind,
              scope === 'filtered' ? filters : undefined,
              entryId,
              scope === 'selection' ? selectedIds : undefined,
              scope === 'accepted',
            )
          }
        >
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
              <option value="selection" disabled={!selectedIds.length}>
                Auswahl ({selectedIds.length})
              </option>
              <option value="filtered">Aktuelle Filter</option>
              <option value="accepted">Alle zugelassenen</option>
            </SelectField>
          )}
          {unsupportedFilter && (
            <p role="status">
              Dieser Filter wird für Ausdrucke nicht unterstützt. Wähle alle
              zugelassenen Nennungen oder entferne den Filter.
            </p>
          )}
          {ready && (
            <AppButton
              tone="secondary"
              disabled={print.busy}
              onClick={() => void print.download()}
            >
              {PRINT_LABELS[print.job!.kind]} herunterladen
            </AppButton>
          )}
          {print.job?.state === 'expired' && (
            <p role="status">Das PDF ist abgelaufen. Bitte erneut erstellen.</p>
          )}
          {print.job?.state === 'unknown' && (
            <AppButton onClick={print.retryStatus}>
              Status erneut prüfen
            </AppButton>
          )}
          {print.busy && (
            <p role="status">
              Das PDF wird vorbereitet. Der Download erscheint hier.
            </p>
          )}
        </FormDialog>
      )}
      {canConfigure && settingsOpen && (
        <PrintSettingsDialog
          eventId={eventId}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </section>
  );
}
