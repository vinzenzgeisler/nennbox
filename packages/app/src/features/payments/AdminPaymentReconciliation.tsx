import { useEffect, useState, type ChangeEvent } from 'react';
import { Button, FileUpload, PageHeader, SelectField, StatusLabel, TextInput } from '@racepilot/ui';
import { adminFetch } from '../../auth.js';

type Booking = { id: string; bookingHash: string; bookingDate: string; amountCents: number; currency: string; confidence: 'certain' | 'suggested' | 'unclear'; reason: string; entryId: string | null; registrationGroupId: string | null; paymentKind: 'exact' | 'partial' | 'overpayment' | 'duplicate' | null; state: 'pending' | 'confirmed' | 'ignored' };
type Candidate = { entryId: string; registrationGroupId: string; orgaCode: string; name: string };
type Mapping = { date: string; amount: string; reference: string; payerName?: string; delimiter?: ',' | ';' | '\t'; decimalSeparator?: ',' | '.'; dateFormat?: 'auto' | 'dd.MM.yyyy' | 'yyyy-MM-dd' | 'dd/MM/yyyy' };
function bytesToBase64(bytes: Uint8Array) { let binary = ''; for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(binary); }
const euro = (cents: number, currency: string) => new Intl.NumberFormat('de-DE', { style: 'currency', currency }).format(cents / 100);

export function AdminPaymentReconciliation({ eventId }: { eventId: string }) {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [mapping, setMapping] = useState<Mapping>({ date: 'Buchungstag', amount: 'Betrag', reference: 'Verwendungszweck', payerName: 'Auftraggeber', delimiter: ';', decimalSeparator: ',' });
  const [file, setFile] = useState<File | null>(null);
  const [encoding, setEncoding] = useState<'utf-8' | 'latin1'>('utf-8');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const reload = async () => {
    if (!eventId) return;
    const [list, people, config] = await Promise.all([
      adminFetch(`/admin/events/${eventId}/payment-reconciliation`, { cache: 'no-store' }),
      adminFetch(`/admin/events/${eventId}/payment-reconciliation/candidates`, { cache: 'no-store' }),
      adminFetch('/admin/organization/payment-csv-mapping', { cache: 'no-store' }),
    ]);
    if (list.ok) setBookings(((await list.json()) as { bookings: Booking[] }).bookings);
    if (people.ok) setCandidates(((await people.json()) as { candidates: Candidate[] }).candidates);
    if (config.ok) {
      const saved = (await config.json()) as { mapping: Mapping | null };
      if (saved.mapping) setMapping(saved.mapping);
    }
  };
  useEffect(() => { void reload(); }, [eventId]);
  const updateMapping = (key: keyof Mapping, value: string) => setMapping((current) => ({ ...current, [key]: value }));
  const saveMapping = async () => {
    setBusy(true); setError('');
    try {
      const response = await adminFetch('/admin/organization/payment-csv-mapping', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(mapping) });
      if (!response.ok) throw new Error('Spaltenzuordnung konnte nicht gespeichert werden.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Speichern fehlgeschlagen'); }
    finally { setBusy(false); }
  };
  const upload = async () => {
    if (!file || !eventId) return;
    setBusy(true); setError('');
    try {
      const format = /\.xml$/i.test(file.name) ? 'camt053' : 'csv';
      const content = encoding === 'latin1' ? bytesToBase64(new Uint8Array(await file.arrayBuffer())) : await file.text();
      const response = await adminFetch(`/admin/events/${eventId}/payment-reconciliation/imports`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ format, content, ...(encoding === 'latin1' ? { encoding } : {}) }) });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error ?? 'Import fehlgeschlagen.');
      setFile(null); await reload();
    } catch (e) { setError(e instanceof Error ? e.message : 'Import fehlgeschlagen'); }
    finally { setBusy(false); }
  };
  const action = async (booking: Booking, kind: 'confirm' | 'ignore', entry?: Candidate) => {
    setBusy(true); setError('');
    try {
      if (entry) {
        const assigned = await adminFetch(`/admin/payment-reconciliation/bookings/${booking.id}/assignment`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ entryId: entry.entryId, registrationGroupId: entry.registrationGroupId }) });
        if (!assigned.ok) throw new Error('Zuordnung konnte nicht gespeichert werden.');
        await reload();
        return;
      }
      const response = await adminFetch(`/admin/payment-reconciliation/bookings/${booking.id}/${kind}${kind === 'confirm' ? `?eventId=${eventId}` : ''}`, { method: 'POST' });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error ?? 'Aktion fehlgeschlagen.');
      await reload();
    } catch (e) { setError(e instanceof Error ? e.message : 'Aktion fehlgeschlagen'); }
    finally { setBusy(false); }
  };
  const safe = bookings.filter((booking) => booking.confidence === 'certain' && booking.state === 'pending' && booking.entryId);
  const confirmAll = async () => { for (const booking of safe) await action(booking, 'confirm'); };
  const onFile = (event: ChangeEvent<HTMLInputElement>) => setFile(event.target.files?.[0] ?? null);
  if (!eventId) return <p>Bitte zuerst eine Veranstaltung auswählen.</p>;
  return <section className="payment-reconciliation">
    <PageHeader title="Zahlungsabgleich" description="Kontoauszüge zuordnen und Zahlungseingänge prüfen." actions={safe.length > 1 ? <Button size={40} disabled={busy} onClick={() => void confirmAll()}>Sichere Treffer bestätigen · {safe.length}</Button> : undefined} />
    <div className="payment-import-panel">
      <div>
        <h2>Kontoauszug importieren</h2>
        <p>CAMT.053 oder CSV. Persönliche Bankdaten werden nach der Zuordnung nicht gespeichert.</p>
      </div>
      <FileUpload label="Datei auswählen" accept=".xml,.csv,text/csv,application/xml" onChange={onFile} {...(file ? { selectedFileName: file.name } : {})} hint="CAMT.053 (XML) oder CSV, bis 6 MB" />
      <SelectField label="Dateikodierung" value={encoding} onChange={(e) => setEncoding(e.target.value as 'utf-8' | 'latin1')}><option value="utf-8">UTF-8</option><option value="latin1">Latin-1</option></SelectField>
      <Button size={40} disabled={!file || busy} onClick={() => void upload()}>Abgleich starten</Button>
    </div>
    <details className="payment-csv-settings">
      <summary>CSV-Spaltenzuordnung</summary>
      <div className="payment-mapping-fields">
        <TextInput label="Datumsspalte" value={mapping.date} onChange={(e) => updateMapping('date', e.target.value)} />
        <TextInput label="Betragsspalte" value={mapping.amount} onChange={(e) => updateMapping('amount', e.target.value)} />
        <TextInput label="Verwendungszweck" value={mapping.reference} onChange={(e) => updateMapping('reference', e.target.value)} />
        <TextInput label="Auftraggeber (optional)" value={mapping.payerName ?? ''} onChange={(e) => updateMapping('payerName', e.target.value)} />
        <SelectField label="Trennzeichen" value={mapping.delimiter ?? ';'} onChange={(e) => updateMapping('delimiter', e.target.value)}><option value=";">Semikolon</option><option value=",">Komma</option><option value="\t">Tab</option></SelectField>
        <SelectField label="Dezimaltrennzeichen" value={mapping.decimalSeparator ?? ','} onChange={(e) => updateMapping('decimalSeparator', e.target.value)}><option value=",">Komma</option><option value=".">Punkt</option></SelectField>
        <Button variant="secondary" size={40} disabled={busy} onClick={() => void saveMapping()}>Zuordnung speichern</Button>
      </div>
    </details>
    {error && <p className="payment-reconciliation-error" role="alert">{error}</p>}
    <div className="payment-booking-list" aria-live="polite">
      <h2>Buchungen <span>{bookings.length}</span></h2>
      {!bookings.length ? <p className="payment-empty">Noch keine Buchungen importiert.</p> : bookings.map((booking) => {
        const status = booking.state === 'confirmed' ? ['done', 'Gebucht'] as const : booking.state === 'ignored' ? ['not_relevant', 'Ignoriert'] as const : booking.confidence === 'certain' ? ['done', 'Sicher'] as const : booking.confidence === 'suggested' ? ['in_progress', 'Vorschlag'] as const : ['missing', 'Unklar'] as const;
        const select = booking.confidence === 'unclear' || !booking.entryId;
        return <article className="payment-booking-row" key={booking.id}>
          <div className="payment-booking-main"><time dateTime={booking.bookingDate}>{new Intl.DateTimeFormat('de-DE').format(new Date(booking.bookingDate))}</time><strong>{euro(booking.amountCents, booking.currency)}</strong><StatusLabel status={status[0]} label={status[1]} /></div>
          <p>{booking.reason}</p>
          <small>Referenz · {booking.bookingHash.slice(0, 12)}</small>
          {booking.state === 'pending' && <div className="payment-booking-actions">
            {select && <SelectField label="Nennung zuordnen" defaultValue="" onChange={(e) => { const candidate = candidates.find((item) => item.entryId === e.target.value); if (candidate) void action(booking, 'confirm', candidate); }}>
              <option value="">Nennung wählen …</option>{candidates.map((candidate) => <option key={candidate.entryId} value={candidate.entryId}>{candidate.orgaCode} · {candidate.name}</option>)}
            </SelectField>}
            {booking.entryId && <Button size={40} disabled={busy} onClick={() => void action(booking, 'confirm')}>Als Zahlung buchen</Button>}
            <Button variant="text" size={40} disabled={busy} onClick={() => void action(booking, 'ignore')}>Ignorieren</Button>
          </div>}
        </article>;
      })}
    </div>
  </section>;
}
