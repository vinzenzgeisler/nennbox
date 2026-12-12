import { useCallback, useState } from 'react';
import {
  AppButton,
  AppEmptyState,
  AppNotice,
  AppSegmented,
  AppSection,
  AppView,
  BottomSheet,
  FilterChips,
  ReasonDialog,
  SheetOptions,
  useCompactTouch,
} from '@nennbox/ui';
import { formatMoney } from '../../format.js';
import { LoadingNotice, RemoteError } from '../remote/RemoteNotice.js';
import { useRemoteResource } from '../remote/useRemoteResource.js';
import { useSessionPermission } from '../shell/SessionPermissions.js';
import { BankAssign } from './BankAssign.js';
import { BankImport } from './BankImport.js';
import { BankLineList, type LineAction } from './BankLines.js';
import { bankApi, type BankBucket, type BankLine } from './bankApi.js';
import { bucketHelp, bucketLabel } from './bankModel.js';
import './payments.css';
import './payments-mobile.css';

const buckets: BankBucket[] = ['certain', 'check', 'none', 'booked', 'ignored'];
/** Booked lines whose payment was reversed only get their own view while there are some. */
const bucketsFor = (reversed: number, current: BankBucket): BankBucket[] =>
  reversed > 0 || current === 'reversed'
    ? ['certain', 'check', 'none', 'reversed', 'booked', 'ignored']
    : buckets;

/**
 * Kontoauszug-Abgleich (#287): import a statement, then confirm, assign or ignore each
 * incoming payment. Proposals come from the server; booking only follows a confirmation.
 */
export function BankStatements({
  eventId,
  importEnabled = true,
}: {
  eventId: string;
  /** Importing needs bank transfer as an active method; assigning and ignoring do not. */
  importEnabled?: boolean;
}) {
  const canWrite = useSessionPermission('payment:write');
  const compact = useCompactTouch();
  const [chooser, setChooser] = useState(false);
  const [bucket, setBucket] = useState<BankBucket>('certain');
  const [offset, setOffset] = useState(0);
  const load = useCallback(
    (signal: AbortSignal) => bankApi.list(eventId, bucket, offset, signal),
    [eventId, bucket, offset],
  );
  const { state, reload } = useRemoteResource(load);
  const [assigning, setAssigning] = useState<BankLine | null>(null);
  const [ignoring, setIgnoring] = useState<BankLine | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [message, setMessage] = useState<string | undefined>();
  const run = async (
    call: () => ReturnType<typeof bankApi.confirm>,
    done: string,
  ) => {
    setBusy(true);
    setError(undefined);
    const outcome = await call();
    setBusy(false);
    if (outcome.ok) {
      setAssigning(null);
      setIgnoring(null);
      setMessage(done);
    } else setError(outcome.message);
    // A refusal usually means the state changed: show the current one.
    reload();
  };
  const act = (line: BankLine, action: LineAction) => {
    setMessage(undefined);
    setError(undefined);
    if (action === 'assign') return setAssigning(line);
    if (action === 'ignore') return setIgnoring(line);
    if (action === 'reopen')
      return void run(
        () => bankApi.reopen(eventId, line.id),
        'Der Eingang ist wieder offen.',
      );
    if (line.proposal?.invoiceId)
      void run(
        () => bankApi.confirm(eventId, line.id, line.proposal!.invoiceId!),
        `${formatMoney(line.amountCents, line.currency)} wurden als Zahlung gebucht.`,
      );
  };
  const counts = state.status === 'ready' ? state.data.counts : null;
  const visible = bucketsFor(counts?.reversed ?? 0, bucket);
  const chooseBucket = (value: string) => {
    setBucket(value as BankBucket);
    setOffset(0);
  };
  return (
    <AppView className={compact ? 'nb-pay-form' : undefined}>
      {canWrite && importEnabled && (
        <AppSection title="Kontoauszug importieren">
          <BankImport
            eventId={eventId}
            onImported={(text) => {
              setMessage(text);
              setBucket('certain');
              setOffset(0);
              reload();
            }}
          />
        </AppSection>
      )}
      {message && <AppNotice tone="success">{message}</AppNotice>}
      {error && !assigning && !ignoring && (
        <AppNotice tone="warning">{error}</AppNotice>
      )}
      {state.status === 'loading' && (
        <LoadingNotice subject="Die Zahlungseingänge" />
      )}
      {state.status === 'error' && (
        <RemoteError
          appDesign
          subject="Die Zahlungseingänge"
          kind={state.kind}
          onRetry={reload}
        />
      )}
      {state.status === 'ready' && counts && (
        <>
          {compact ? (
            <>
              <FilterChips
                label="Zahlungseingänge nach Zuordnung"
                chips={[
                  {
                    id: 'bucket',
                    label: `Ansicht: ${bucketLabel[bucket]} (${counts[bucket]})`,
                    haspopup: true,
                    onPress: () => setChooser(true),
                  },
                ]}
              />
              <BottomSheet
                open={chooser}
                title="Zahlungseingänge anzeigen"
                closeLabel="Schließen"
                onClose={() => setChooser(false)}
              >
                <SheetOptions
                  label="Zahlungseingänge nach Zuordnung"
                  value={bucket}
                  options={visible.map((value) => ({
                    key: value,
                    label: `${bucketLabel[value]} (${counts[value]})`,
                  }))}
                  onChoose={(value) => {
                    chooseBucket(value);
                    setChooser(false);
                  }}
                />
              </BottomSheet>
            </>
          ) : (
            <AppSegmented
              label="Zahlungseingänge nach Zuordnung"
              value={bucket}
              onChange={chooseBucket}
              options={visible.map((value) => ({
                value,
                label: `${bucketLabel[value]} (${counts[value]})`,
              }))}
            />
          )}
          <p className="nb-pay-sub">
            {bucketHelp[bucket]}
            {state.data.openCents > 0 &&
              !['booked', 'reversed', 'ignored'].includes(bucket) &&
              ` Noch nicht gebucht: ${formatMoney(state.data.openCents)}.`}
          </p>
          {state.data.items.length === 0 ? (
            <AppEmptyState
              title="Keine Zahlungseingänge in dieser Ansicht"
              description={
                Object.values(counts).some((count) => count > 0)
                  ? 'Hier ist nichts zu tun. Wähle eine andere Ansicht, um die übrigen Eingänge zu sehen.'
                  : canWrite
                    ? 'Importiere einen Kontoauszug, um Überweisungen abzugleichen.'
                    : 'Es wurden noch keine Kontoauszüge importiert.'
              }
            />
          ) : (
            <BankLineList
              items={state.data.items}
              canWrite={canWrite}
              busy={busy}
              onAction={act}
            />
          )}
          {state.data.total > offset + state.data.items.length && (
            <AppButton onClick={() => setOffset(offset + 50)}>
              Weitere anzeigen
            </AppButton>
          )}
        </>
      )}
      {assigning && (
        <BankAssign
          eventId={eventId}
          line={assigning}
          busy={busy}
          error={error}
          onClose={() => setAssigning(null)}
          onPick={(invoiceId) =>
            void run(
              () => bankApi.confirm(eventId, assigning.id, invoiceId),
              `${formatMoney(assigning.amountCents, assigning.currency)} wurden als Zahlung gebucht.`,
            )
          }
        />
      )}
      {canWrite && (
        <ReasonDialog
          open={ignoring !== null}
          title="Eingang ignorieren"
          message="Der Eingang wird nicht gebucht, bleibt aber unter „Ignoriert“ sichtbar und lässt sich wieder öffnen."
          reasonLabel="Grund (zum Beispiel Spende oder fremde Zahlung)"
          confirmLabel="Ignorieren"
          cancelLabel="Abbrechen"
          closeLabel="Schließen"
          reasonMaxLength={200}
          busy={busy}
          error={error}
          onClose={() => setIgnoring(null)}
          onConfirm={(reason) =>
            ignoring &&
            void run(
              () => bankApi.ignore(eventId, ignoring.id, reason),
              'Der Eingang wurde ignoriert.',
            )
          }
        />
      )}
    </AppView>
  );
}
