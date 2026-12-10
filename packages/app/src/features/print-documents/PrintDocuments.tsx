import { useState, type ReactNode } from 'react';
import { useRuntimeCapability } from '../shell/RuntimeCapabilities.js';
import {
  AppActions,
  AppButton,
  FormDialog,
  Icon,
  Menu,
  MenuItem,
  SelectField,
} from '@nennbox/ui';
import { useSessionPermission } from '../shell/SessionPermissions.js';
import type { EntryQuery } from '../entries/AdminEntriesModel.js';
import { PRINT_LABELS, printRequest, type PrintKind } from './printApi.js';
import { PrintSettingsDialog } from './PrintSettingsDialog.js';
import { usePrintDocument } from './usePrintDocument.js';
import './print-documents.css';

export function PrintDocuments({
  eventId,
  filters,
  entryId,
  selectedIds = [],
  presentation = 'inline',
  menuLead,
}: {
  eventId: string;
  filters?: EntryQuery;
  entryId?: string;
  selectedIds?: readonly string[];
  /**
   * `inline`: Drucken and Druckeinstellungen as buttons (desktop). `menu`: both
   * as items of one "…" menu, after `menuLead` (phone). `button`: only Drucken.
   */
  presentation?: 'inline' | 'menu' | 'button';
  menuLead?: ReactNode;
}) {
  const hasPrintPermission = useSessionPermission('entry:print');
  const printAvailable = useRuntimeCapability('documents.print');
  const canPrint = hasPrintPermission && printAvailable;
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
  if (
    !eventId ||
    (presentation !== 'menu' &&
      !hasPrintPermission &&
      (!canConfigure || entryId))
  )
    return null;
  const openPrint = () => {
    setScope(selectedIds.length ? 'selection' : 'filtered');
    setOpen(true);
  };
  const query = scope === 'filtered' ? filters : undefined;
  const selection = scope === 'selection' ? selectedIds : undefined;
  const acceptedOnly = scope === 'accepted';
  const currentRequest = printRequest(
    eventId,
    kind,
    query,
    entryId,
    selection,
    acceptedOnly,
  );
  const ready =
    !unsupportedFilter &&
    print.job?.state === 'finished' &&
    print.job.requestKey === currentRequest.key;
  return (
    <section className="nb-print-documents" aria-label="Ausdrucke">
      {presentation === 'menu' ? (
        <Menu label="Aktionen für die Liste">
          {menuLead}
          {canPrint && (
            <MenuItem onClick={openPrint}>
              <Icon name="export" />
              Drucken
            </MenuItem>
          )}
          {canConfigure && !entryId && (
            <MenuItem onClick={() => setSettingsOpen(true)}>
              <Icon name="settings" />
              Druckeinstellungen
            </MenuItem>
          )}
        </Menu>
      ) : (
        <AppActions>
          {canPrint && (
            <AppButton tone="secondary" onClick={openPrint}>
              Drucken
            </AppButton>
          )}
          {canConfigure && !entryId && presentation === 'inline' && (
            <AppButton tone="ghost" onClick={() => setSettingsOpen(true)}>
              Druckeinstellungen
            </AppButton>
          )}
        </AppActions>
      )}
      {hasPrintPermission && !printAvailable && (
        <p role="status">
          Drucken ist derzeit nicht verfügbar. Die PDF-Erstellung ist für diese
          Installation nicht eingerichtet.
        </p>
      )}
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
            void print.create(kind, query, entryId, selection, acceptedOnly)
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
              onClick={() => void print.download(currentRequest.key)}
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
