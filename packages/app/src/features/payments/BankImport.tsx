import { useState } from 'react';
import {
  AppButton,
  AppFileInput,
  AppNotice,
  AppSelect,
  AppTable,
  useCompactTouch,
} from '@nennbox/ui';
import { formatDay, formatMoney } from '../../format.js';
import { bankApi, type BankPreview, type CsvMapping } from './bankApi.js';

const NONE = '';
const index = (value: string): number | null =>
  value === NONE ? null : Number(value);

/** Column choice for CSV files whose layout was not recognized, or to correct a detected one. */
function ColumnChoice({
  preview,
  mapping,
  onChange,
}: {
  preview: NonNullable<BankPreview['preview']>;
  mapping: CsvMapping | null;
  onChange: (next: CsvMapping) => void;
}) {
  const base: CsvMapping = mapping ?? {
    headerRow: preview.headerRow,
    date: -1,
    amount: null,
    credit: null,
    remittance: [],
    payerName: null,
    payerIban: null,
    currency: null,
    bankReference: null,
  };
  const options = (optional: boolean) => (
    <>
      <option value={NONE}>{optional ? 'Keine' : 'Bitte wählen'}</option>
      {preview.headers.map((header, i) => (
        <option key={i} value={i}>
          {`${i + 1}: ${header || '(ohne Name)'}`}
        </option>
      ))}
    </>
  );
  const field = (
    label: string,
    value: number | null,
    set: (n: number | null) => CsvMapping,
    optional = false,
  ) => (
    <AppSelect
      label={label}
      value={value === null || value < 0 ? NONE : String(value)}
      onChange={(event) => onChange(set(index(event.target.value)))}
    >
      {options(optional)}
    </AppSelect>
  );
  return (
    <div className="nb-pay-toolbar" aria-label="Spaltenzuordnung">
      {field('Buchungstag', base.date < 0 ? null : base.date, (n) => ({
        ...base,
        date: n ?? -1,
      }))}
      {field('Betrag', base.amount ?? base.credit, (n) => ({
        ...base,
        amount: n,
        credit: null,
      }))}
      {field('Verwendungszweck', base.remittance[0] ?? null, (n) => ({
        ...base,
        remittance: n === null ? [] : [n],
      }))}
      {field(
        'Name des Zahlers',
        base.payerName,
        (n) => ({ ...base, payerName: n }),
        true,
      )}
      {field(
        'Soll/Haben-Kennzeichen',
        base.indicator ?? null,
        (n) => ({ ...base, indicator: n }),
        true,
      )}
      {field(
        'Status (vorgemerkt)',
        base.status ?? null,
        (n) => ({ ...base, status: n }),
        true,
      )}
    </div>
  );
}

const complete = (mapping: CsvMapping | null) =>
  Boolean(
    mapping &&
    mapping.date >= 0 &&
    (mapping.amount !== null || mapping.credit !== null),
  );

/** Choose a statement, check what would be imported, then import. Nothing is booked here. */
export function BankImport({
  eventId,
  onImported,
}: {
  eventId: string;
  onImported: (message: string) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<BankPreview | null>(null);
  const [mapping, setMapping] = useState<CsvMapping | null>(null);
  const [detected, setDetected] = useState({ indicator: false, status: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [fileKey, setFileKey] = useState(0);
  const compact = useCompactTouch();
  const read = async (next: File, chosen?: CsvMapping) => {
    setBusy(true);
    setError(undefined);
    const result = await bankApi.preview(eventId, next, chosen);
    setBusy(false);
    if (!result.ok) {
      setPreview(null);
      setError(result.message);
      return;
    }
    if (!chosen) {
      const initial = result.body.preview?.mapping;
      setDetected({
        indicator: initial?.indicator != null,
        status: initial?.status != null,
      });
    }
    setPreview(result.body);
    setMapping(chosen ?? result.body.preview?.mapping ?? null);
  };
  const choose = (next: File | undefined) => {
    setFile(next ?? null);
    setPreview(null);
    setMapping(null);
    setDetected({ indicator: false, status: false });
    setError(undefined);
    if (next) void read(next);
  };
  const fresh = preview ? preview.credits - preview.duplicates : 0;
  const importNow = async () => {
    if (!file) return;
    setBusy(true);
    setError(undefined);
    const result = await bankApi.importFile(
      eventId,
      file,
      mapping ?? undefined,
    );
    setBusy(false);
    if (!result.ok) return setError(result.message);
    setFile(null);
    setPreview(null);
    setMapping(null);
    setDetected({ indicator: false, status: false });
    setFileKey((key) => key + 1);
    onImported(
      `${result.body.added} Zahlungseingänge importiert, ${result.body.duplicates} waren bereits bekannt.`,
    );
  };
  return (
    <div className="nb-app-stack">
      <AppFileInput
        key={fileKey}
        label="Kontoauszug (CAMT.053-XML oder CSV)"
        accept=".xml,.csv,.txt,text/csv,text/xml,application/xml"
        disabled={busy}
        onChange={(event) => choose(event.target.files?.[0])}
      />
      {error && <AppNotice tone="warning">{error}</AppNotice>}
      {preview?.preview && (preview.needsMapping || mapping) && (
        <ColumnChoice
          preview={preview.preview}
          mapping={mapping}
          onChange={(next) => {
            setMapping(next);
            if (file && complete(next)) void read(file, next);
          }}
        />
      )}
      {detected.indicator && mapping?.indicator === null && (
        <AppNotice tone="warning">
          Schutz deaktiviert: Die erkannte Soll/Haben-Spalte wird nicht
          ausgewertet. Dadurch können Belastungen mit positivem Betrag als
          Zahlungseingänge importiert werden. Bitte prüfe die Vorschau oder
          wähle die Spalte wieder aus.
        </AppNotice>
      )}
      {detected.status && mapping?.status === null && (
        <AppNotice tone="warning">
          Schutz deaktiviert: Die erkannte Statusspalte wird nicht ausgewertet.
          Dadurch können vorgemerkte Umsätze als Zahlungseingänge importiert
          werden. Bitte prüfe die Vorschau oder wähle die Spalte wieder aus.
        </AppNotice>
      )}
      {preview && !preview.needsMapping && (
        <>
          <AppNotice tone="info">
            {`${preview.credits} Gutschriften über ${formatMoney(preview.totalCents)} gefunden, davon ${preview.duplicates} bereits importiert. ${preview.skipped} Buchung(en) (Belastungen u. a.) werden übersprungen.`}
          </AppNotice>
          {compact ? (
            <ul
              className="nb-pay-sample"
              aria-label="Vorschau der Zahlungseingänge"
            >
              {preview.sample.map((row, i) => (
                <li key={i}>
                  <span>
                    <strong>{row.payerName ?? 'Unbekannter Zahler'}</strong>
                    <span className="nb-pay-sub">
                      {`${formatDay(row.bookingDate)} · ${row.remittance || 'ohne Verwendungszweck'}`}
                    </span>
                  </span>
                  <span className="nb-pay-money">
                    {formatMoney(row.amountCents)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <AppTable
              headers={['Datum', 'Zahler', 'Verwendungszweck', 'Betrag']}
            >
              {preview.sample.map((row, i) => (
                <tr key={i}>
                  <td>{formatDay(row.bookingDate)}</td>
                  <td>{row.payerName ?? '–'}</td>
                  <td>{row.remittance || '–'}</td>
                  <td className="nb-pay-money">
                    {formatMoney(row.amountCents)}
                  </td>
                </tr>
              ))}
            </AppTable>
          )}
          <div className="nb-app-inline">
            <AppButton
              tone="primary"
              disabled={busy || fresh === 0}
              onClick={() => void importNow()}
            >
              {busy ? 'Bitte warten …' : `${fresh} Eingänge importieren`}
            </AppButton>
            <span className="nb-pay-sub">
              Importieren bucht nichts. Gebucht wird erst, wenn du einen Eingang
              bestätigst.
            </span>
          </div>
        </>
      )}
      {preview?.needsMapping && (
        <AppNotice tone="info">
          Die Spalten dieser Datei wurden nicht erkannt. Bitte wähle
          Buchungstag, Betrag und Verwendungszweck aus.
        </AppNotice>
      )}
    </div>
  );
}
