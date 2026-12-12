import { useCallback, useRef, useState } from 'react';
import { z } from 'zod';
import {
  AppButton,
  AppSection,
  AppTextInput,
  AppView,
  useCompactTouch,
} from '@nennbox/ui';
import { MobileCashSessions } from './MobileCashSessions.js';
import { formatMoney } from '../../format.js';
import { LoadingNotice, RemoteError } from '../remote/RemoteNotice.js';
import { useRemoteResource } from '../remote/useRemoteResource.js';
import { cashApi } from './cashApi.js';
import { CashDialog } from './CashDialog.js';
import { CashReport } from './CashReport.js';
import {
  downloadFile,
  receiptPath,
  type MutationOutcome,
} from './paymentsApi.js';
import { parseAmount } from './paymentsModel.js';
import { CashSearch } from './CashSearch.js';

export function CashStation({
  eventId,
  currency,
  bookingEnabled = true,
}: {
  eventId: string;
  currency: string;
  bookingEnabled?: boolean;
}) {
  const compact = useCompactTouch();
  const load = useCallback(
    (signal: AbortSignal) => cashApi.sessions(eventId, signal),
    [eventId],
  );
  const { state, reload } = useRemoteResource(load);
  const [opening, setOpening] = useState(false);
  const [label, setLabel] = useState('');
  const [float, setFloat] = useState('0');
  const parsedFloat = /^0([,.]00?)?$/.test(float.trim())
    ? 0
    : parseAmount(float);
  const openingCents =
    parsedFloat !== null && parsedFloat <= 2147483647 ? parsedFloat : null;
  const [report, setReport] = useState<{ id: string; closing: boolean } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const [error, setError] = useState<string>();
  const [receipt, setReceipt] = useState<string>();
  const [notice, setNotice] = useState('');
  async function mutate(
    action: () => Promise<MutationOutcome>,
    done: (body: unknown) => void,
  ) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError(undefined);
    try {
      const result = await action();
      if (!result.ok) {
        setError(result.message);
        reload();
        return;
      }
      done(result.body);
      reload();
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  if (state.status === 'loading') return <LoadingNotice subject="Die Kasse" />;
  if (state.status === 'error')
    return (
      <RemoteError
        appDesign
        subject="Die Kasse"
        kind={state.kind}
        onRetry={reload}
      />
    );
  const sessions = state.data.sessions;
  const active = sessions.find((session) => !session.closedAt);
  const selectedReport = sessions.find((session) => session.id === report?.id);
  return (
    <AppView className={compact ? 'nb-pay-form' : undefined}>
      <AppSection
        title="Kasse"
        hideTitle={compact}
        description={
          compact
            ? undefined
            : 'Veranstaltungsmodus · Deine eigenen Kassensitzungen'
        }
      >
        {error && !opening && !report && <p role="alert">{error}</p>}
        {!bookingEnabled && (
          <p role="status">
            Vor-Ort-Zahlung ist deaktiviert. Du kannst die Kasse nur prüfen und
            abschließen.
          </p>
        )}
        {notice && <p role="status">{notice}</p>}
        {receipt && (
          <AppButton
            disabled={busy}
            onClick={async () => {
              if (
                !(await downloadFile(receiptPath(receipt), 'Zahlungsbeleg.pdf'))
              )
                setError(
                  'Der Beleg konnte nicht geladen werden. Bitte erneut versuchen.',
                );
            }}
          >
            Letzten Beleg herunterladen
          </AppButton>
        )}
        {active ? (
          <>
            <h3>{active.label}</h3>
            <p>
              Bar: {formatMoney(active.cashCents, currency)} · Karte:{' '}
              {formatMoney(active.cardCents, currency)}
            </p>
            <div className="nb-pay-toolbar">
              <AppButton
                disabled={busy}
                onClick={() => {
                  setError(undefined);
                  setReport({ id: active.id, closing: false });
                }}
              >
                Kassenbericht
              </AppButton>
              <AppButton
                disabled={busy}
                onClick={() => {
                  setError(undefined);
                  setReport({ id: active.id, closing: true });
                }}
              >
                Kasse abschließen
              </AppButton>
            </div>
            {bookingEnabled && (
              <CashSearch
                key={active.id}
                eventId={eventId}
                busy={busy}
                error={error}
                onClearError={() => setError(undefined)}
                onBook={(invoice, method, done) => {
                  void mutate(
                    () =>
                      cashApi.book(
                        eventId,
                        active.id,
                        invoice.invoiceId,
                        method,
                        invoice.openCents,
                      ),
                    (body) => {
                      const parsed = z
                        .object({ paymentId: z.string() })
                        .safeParse(body);
                      setReceipt(
                        parsed.success ? parsed.data.paymentId : undefined,
                      );
                      setNotice(
                        parsed.success
                          ? 'Zahlung gebucht.'
                          : 'Zahlung gebucht. Der Beleg ist im Bereich Buchungen verfügbar.',
                      );
                      done();
                    },
                  );
                }}
              />
            )}
          </>
        ) : bookingEnabled ? (
          <>
            <p>
              Öffne eine Kassensitzung, bevor du Bar- oder Kartenzahlungen
              buchst.
            </p>
            <AppButton
              tone="primary"
              onClick={() => {
                setLabel('');
                setFloat('0');
                setError(undefined);
                setOpening(true);
              }}
            >
              Kasse öffnen
            </AppButton>
          </>
        ) : null}
      </AppSection>
      <AppSection title="Deine Kassensitzungen">
        {sessions.length === 0 ? (
          <p>Noch keine Kassensitzungen.</p>
        ) : compact ? (
          <MobileCashSessions
            sessions={sessions}
            currency={currency}
            listLabel="Kassensitzungen"
            openLabel={(session) =>
              `${session.label} · ${session.closedAt ? 'Abgeschlossen' : 'Offen'}`
            }
            onOpen={(session) => {
              setError(undefined);
              setReport({ id: session.id, closing: false });
            }}
            busy={busy}
          />
        ) : (
          <ul className="nb-cash-results" aria-label="Kassensitzungen">
            {sessions.map((session) => (
              <li key={session.id}>
                <AppButton
                  disabled={busy}
                  onClick={() => {
                    setError(undefined);
                    setReport({ id: session.id, closing: false });
                  }}
                >
                  {session.label} ·{' '}
                  {session.closedAt ? 'Abgeschlossen' : 'Offen'}
                </AppButton>
              </li>
            ))}
          </ul>
        )}
      </AppSection>
      {opening && (
        <CashDialog
          title="Kasse öffnen"
          onClose={() => setOpening(false)}
          confirmLabel="Kassensitzung öffnen"
          disabled={!label.trim() || openingCents === null}
          busy={busy}
          error={error}
          onConfirm={() => {
            void mutate(
              () => cashApi.open(eventId, label.trim(), openingCents ?? 0),
              () => {
                setOpening(false);
                setNotice('Kassensitzung geöffnet.');
              },
            );
          }}
        >
          <AppTextInput
            label="Anfangsbestand (Wechselgeld)"
            inputMode="decimal"
            value={float}
            onChange={(event) => setFloat(event.target.value)}
          />
          <AppTextInput
            label="Bezeichnung der Kassensitzung"
            value={label}
            maxLength={80}
            onChange={(event) => setLabel(event.target.value)}
          />
        </CashDialog>
      )}
      {selectedReport && report && (
        <CashReport
          key={`${report.id}:${report.closing}`}
          eventId={eventId}
          session={selectedReport}
          closing={report.closing}
          busy={busy}
          error={error}
          currency={currency}
          onClose={() => setReport(null)}
          onConfirm={(cents) => {
            void mutate(
              () => cashApi.close(eventId, selectedReport.id, cents),
              () => {
                setReport(null);
                setNotice('Kassensitzung abgeschlossen.');
              },
            );
          }}
        />
      )}
    </AppView>
  );
}
