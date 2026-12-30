import { useSessionPermission } from '../../shell/SessionPermissions.js';
import { AppButton, AppNotice, AppSection, DocumentList } from '@nennbox/ui';
import type { EntryResponse as Entry } from '@nennbox/contracts';
import { AdminFileDownload } from '../AdminFileDownload.js';
import { uploadLines, type UploadLine } from '../documents/documentLines.js';
import { uploadRows } from '../documents/uploadRows.js';
import { PrintDocuments } from '../../print-documents/PrintDocuments.js';
import { DocumentStatusPill } from '../documents/DocumentStatusPill.js';
import { useWaiverReceipt } from '../documents/useWaiverReceipt.js';
import { waiverRow } from '../documents/waiverRow.js';
import { formatMoney } from './entryDetailModel.js';
import { EntryPaymentNotes } from './EntryPaymentNotes.js';

type Dimension = NonNullable<Entry['statusProjection']>['dimensions'][number];
export type DimensionAction = {
  dimension: 'technical_inspection' | 'waiver';
  status: string;
  label: string;
};

/** Parses the dimension's next action key "waiver:signed" into an executable step. */
export function dimensionAction(item: Dimension): DimensionAction | null {
  const [dimension, status] = item.nextAction?.key.split(':') ?? [];
  return (dimension === 'technical_inspection' || dimension === 'waiver') &&
    status
    ? { dimension, status, label: item.nextAction!.label.de }
    : null;
}

export function EntryDocumentsSection({
  entry,
  busy,
  onUpdated,
  onRecordPayment,
  onRefundPayment,
  onAbandonRefund,
  onReconcileRefund,
  onReviewDocument,
  onRejectDocument,
  onRequestDocument,
}: {
  entry: Entry;
  busy: boolean;
  /** Receives the refreshed entry after the waiver receipt changed. */
  onUpdated: (entry: Entry) => void;
  onRecordPayment: () => void;
  onRefundPayment: () => void;
  onReconcileRefund?:
    ((key: string, amountCents: number, currency: string) => void) | undefined;
  onAbandonRefund?:
    ((key: string, amountCents: number, currency: string) => void) | undefined;
  onReviewDocument: (line: UploadLine) => void;
  onRejectDocument: (line: UploadLine) => void;
  onRequestDocument?: ((line: UploadLine) => void) | undefined;
}) {
  const canWrite = useSessionPermission('entry:write');
  const canInspect = useSessionPermission('entry:inspect');
  const canPay = useSessionPermission('payment:write');
  const waiver = useWaiverReceipt(entry, onUpdated);
  const projection = entry.statusProjection?.dimensions ?? [];
  const uploads = (entry.adminDetails?.customAnswers ?? []).filter(
    (answer) => answer.fileDownloadUrl,
  );
  const invoice = entry.adminDetails?.invoice;
  const payment = projection.find((item) => item.key === 'payment');
  const rows = [
    ...uploadRows(entry.id, uploadLines(entry), {
      busy,
      onReview: canWrite ? onReviewDocument : undefined,
      onReject: canWrite ? onRejectDocument : undefined,
      onRequest: canWrite ? onRequestDocument : undefined,
    }),
    ...uploads.map((answer) => ({
      id: `upload-${answer.key}`,
      label: answer.label,
      status: <DocumentStatusPill status="done" label="Vorhanden" />,
      action: <AdminFileDownload url={answer.fileDownloadUrl!} />,
    })),
    ...projection
      .filter(
        (item) => item.key === 'waiver' && item.meaning !== 'not_relevant',
      )
      .map((item) => waiverRow(item, canInspect ? waiver : undefined)),
    ...(payment && payment.meaning !== 'not_relevant'
      ? [
          {
            id: 'payment',
            label: `Startgeld${
              invoice
                ? ` · ${formatMoney(invoice.totalCents, invoice.currency)}`
                : entry.priceSnapshot
                  ? ` · ${formatMoney(entry.priceSnapshot.totalCents, entry.priceSnapshot.currency)}`
                  : ''
            }`,
            status: (
              <DocumentStatusPill
                status={payment.meaning}
                label={payment.label.de}
              />
            ),
            action:
              canPay &&
              payment.value !== 'refund_pending' &&
              invoice &&
              (invoice.status === 'open' ||
                invoice.status === 'partially_paid') ? (
                <AppButton tone="secondary" onClick={onRecordPayment}>
                  Zahlung erfassen
                </AppButton>
              ) : undefined,
          },
        ]
      : []),
  ];
  return (
    <AppSection
      appearance="card"
      title="Unterlagen und Zahlung"
      action={
        <PrintDocuments
          key={entry.id}
          eventId={entry.eventId}
          entryId={entry.id}
          presentation="button"
        />
      }
    >
      <DocumentList
        items={rows}
        empty={<p>Für diese Nennung sind keine Unterlagen erforderlich.</p>}
      />
      {waiver.error && <AppNotice tone="error">{waiver.error}</AppNotice>}
      {canPay &&
        invoice &&
        (invoice.providerPayments.some((item) => item.refundableCents > 0) ||
          invoice.manualPayments?.some((item) => item.refundableCents > 0)) && (
          <div>
            <AppButton tone="secondary" onClick={onRefundPayment}>
              {invoice.manualPayments?.some((item) => item.refundableCents > 0)
                ? 'Erstattung / Rückzahlung'
                : 'Erstattung auslösen'}
            </AppButton>
          </div>
        )}
      {invoice && (
        <EntryPaymentNotes
          invoice={invoice}
          busy={busy}
          canPay={canPay}
          onReconcileRefund={onReconcileRefund}
          onAbandonRefund={onAbandonRefund}
        />
      )}
    </AppSection>
  );
}
