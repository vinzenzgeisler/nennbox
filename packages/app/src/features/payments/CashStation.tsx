import { useCallback, useRef, useState } from 'react';
import { z } from 'zod';
import { AppButton, AppSection, AppTextInput, AppView } from '@nennbox/ui';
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
import { CashSearch } from './CashSearch.js';

export function CashStation({
  eventId,
  currency,
}: {
  eventId: string;
  currency: string;
}) {
  const load = useCallback(
    (signal: AbortSignal) => cashApi.sessions(eventId, signal),
    [eventId],
  );
  const { state, reload } = useRemoteResource(load);
  const [opening, setOpening] = useState(false);
  const [label, setLabel] = useState('');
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
    <AppView>
      <AppSection
        title="Kasse"
        description="Veranstaltungsmodus · Deine eigenen Kassensitzungen"
      >
        {error && !opening && !report && <p role="alert">{error}</p>}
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
          </>
        ) : (
          <>
            <p>
              Öffne eine Kassensitzung, bevor du Bar- oder Kartenzahlungen
              buchst.
            </p>
            <AppButton
              tone="primary"
              onClick={() => {
                setLabel('');
                setError(undefined);
                setOpening(true);
              }}
            >
              Kasse öffnen
            </AppButton>
          </>
        )}
      </AppSection>
      <AppSection title="Deine Kassensitzungen">
        {sessions.length === 0 ? (
          <p>Noch keine Kassensitzungen.</p>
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
          disabled={!label.trim()}
          busy={busy}
          error={error}
          onConfirm={() => {
            void mutate(
              () => cashApi.open(eventId, label.trim()),
              () => {
                setOpening(false);
                setNotice('Kassensitzung geöffnet.');
              },
            );
          }}
        >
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
