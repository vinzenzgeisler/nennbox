import { JobEnvelope } from '@nennbox/contracts';
import {
  entryExportFields,
  resolveCanonicalOrigin,
  type PrintDocumentRepository,
  type EventRepository,
  type CanonicalOrigin,
  renderEntryCsv,
  validatePaymentRecipient,
  type ArtifactJobRepository,
  type EntryExportField,
  type EntryExportRow,
  type EntryConfirmationRepository,
  type EntryExportRepository,
  type ObjectStorageProvider,
  type OrganizationRepository,
  type PaymentRecipientRepository,
} from '@nennbox/core';
import {
  createEntryConfirmationPdf,
  createPrintDocumentsPdf,
} from '@nennbox/artifacts/pdf';
import { createJobContext } from './index.js';

export function createArtifactTask(deps: {
  deploymentMode: 'community' | 'cloud';
  communityOrganizationId?: string;
  getOrganization(id: string): Promise<{ status: string } | null>;
  jobs: ArtifactJobRepository;
  organizations: OrganizationRepository;
  confirmations: EntryConfirmationRepository;
  exports: EntryExportRepository;
  storage: ObjectStorageProvider;
  printDocuments?: PrintDocumentRepository;
  events?: EventRepository;
  canonicalOrigin?: CanonicalOrigin;
  paymentRecipients?: PaymentRecipientRepository;
  branding?: { primaryColor?: string; version?: string };
}) {
  return async (
    payload: unknown,
    helpers: { job: { id: string; attempts?: number; max_attempts?: number } },
  ) => {
    const envelope = JobEnvelope.safeParse(payload);
    if (!envelope.success || envelope.data.type !== 'artifact.generate') return;
    const artifactPayload = envelope.data.payload;
    if (
      !artifactPayload ||
      typeof artifactPayload !== 'object' ||
      !('artifactJobId' in artifactPayload)
    )
      return;
    const jobId = artifactPayload.artifactJobId;
    if (typeof jobId !== 'string') return;
    const ctx = await createJobContext(envelope.data, {
      deploymentMode: deps.deploymentMode,
      ...(deps.communityOrganizationId
        ? { communityOrganizationId: deps.communityOrganizationId }
        : {}),
      getOrganization: deps.getOrganization,
      jobId: helpers.job.id,
    });
    const requestCtx = {
      ...ctx,
      permissions: new Set<string>(),
      capabilities: new Set<string>(),
    };
    const job = await deps.jobs.claim(ctx, jobId);
    if (!job) {
      const current = await deps.jobs.getById(requestCtx, jobId);
      if (!current || current.status === 'ready' || current.status === 'failed')
        return;
      throw new Error(`Artifact job is already ${current.status}; retry later`);
    }
    if (job.organizationId !== ctx.organizationId) return;
    try {
      let bytes: Uint8Array;
      let contentType: string;
      if (job.kind === 'waiver_pdf' || job.kind === 'stamp_card_pdf') {
        if (!deps.printDocuments || !deps.events || !deps.canonicalOrigin)
          throw new Error('Print dependencies unavailable');
        const [settings, entries, event, organization, origin] =
          await Promise.all([
            deps.printDocuments.getSettings(requestCtx, job.eventId),
            deps.printDocuments.listEntries(
              requestCtx,
              job.eventId,
              job.filters,
            ),
            deps.events.getById(requestCtx, job.eventId),
            deps.organizations.getById(requestCtx),
            resolveCanonicalOrigin(deps.canonicalOrigin, ctx),
          ]);
        if (
          !settings ||
          !event ||
          !organization ||
          !origin ||
          entries.length === 0
        )
          throw new Error('Print data unavailable');
        bytes = await createPrintDocumentsPdf({
          kind: job.kind,
          organizationName: organization.name,
          eventName: event.name,
          eventStartsOn: event.startsOn,
          eventTimezone: organization.timezone,
          ...settings,
          waiverText: settings.waiverText
            .replaceAll('{verein}', organization.name)
            .replaceAll('{veranstaltung}', event.name),
          entries: entries.map((entry) => ({
            ...entry,
            adminUrl: `${origin}/app?eventId=${job.eventId}&entryId=${entry.entryId}`,
          })),
        });
        contentType = 'application/pdf';
      } else if (job.kind === 'confirmation_pdf') {
        if (!job.registrationGroupId)
          throw new Error('Confirmation group unavailable');
        const [data, organization] = await Promise.all([
          deps.confirmations.getByGroup(
            requestCtx,
            job.eventId,
            job.registrationGroupId,
          ),
          deps.organizations.getById(requestCtx),
        ]);
        if (!data || !organization)
          throw new Error('Confirmation data unavailable');
        let paymentRecipient = null;
        if (deps.paymentRecipients) {
          const candidate = await deps.paymentRecipients.get(requestCtx);
          if (candidate) paymentRecipient = validatePaymentRecipient(candidate);
        }
        bytes = await createEntryConfirmationPdf({
          language: data.language ?? 'de',
          eventName: data.eventName,
          eventStartsOn: data.eventStartsOn,
          driverName: data.driverName,
          vehicle: data.vehicles.join(', '),
          classes: data.classes,
          priceSnapshot: data.priceSnapshot,
          outstandingCents: data.outstandingCents,
          paymentRecipient,
          paymentReference: data.paymentReference,
          orgaCodes: data.orgaCodes,
          bankTransferCapability: paymentRecipient !== null,
          branding: {
            organizationName: organization.name,
            primaryColor: deps.branding?.primaryColor ?? '#174ea6',
            contactEmail: organization.contactEmail,
            version: deps.branding?.version ?? '1',
          },
        });
        contentType = 'application/pdf';
      } else {
        const rows = await deps.exports.listByEvent(
          requestCtx,
          job.eventId,
          job.filters,
        );
        const labels: Record<EntryExportField, string> = {
          driver: 'Fahrer',
          vehicle: 'Fahrzeug',
          class: 'Klasse',
          startNumber: 'Startnummer',
          orgaCode: 'Nenncode',
          status: 'Status',
          price: 'Fälliges Gruppen-Nenngeld (Dezimalbetrag)',
        };
        const fields = job.fields.filter((field): field is EntryExportField =>
          entryExportFields.some((candidate) => candidate === field),
        );
        if (fields.length !== job.fields.length || fields.length === 0)
          throw new Error('Invalid persisted export fields');
        const valueFor = (
          row: EntryExportRow,
          field: EntryExportField,
        ): string | number | null => {
          switch (field) {
            case 'driver':
              return row.driver;
            case 'vehicle':
              return row.vehicle;
            case 'class':
              return row.class;
            case 'startNumber':
              return row.startNumber;
            case 'orgaCode':
              return row.orgaCode;
            case 'status':
              return (
                row.statusLabelDe ??
                {
                  pending: 'Ausstehend',
                  waitlisted: 'Warteliste',
                  accepted: 'Angenommen',
                  rejected: 'Abgelehnt',
                  withdrawn: 'Zurückgezogen',
                }[row.status] ??
                row.status
              );
            case 'price':
              return row.priceCents === null
                ? null
                : (row.priceCents / 100).toFixed(2).replace('.', ',');
            default: {
              const exhaustive: never = field;
              return exhaustive;
            }
          }
        };
        const csv = renderEntryCsv(
          [
            fields.map((field) => labels[field]),
            ...rows.map((row) => fields.map((field) => valueFor(row, field))),
          ],
          job.delimiter,
        );
        bytes = new TextEncoder().encode(`\uFEFF${csv}`);
        contentType = 'text/csv; charset=utf-8';
      }
      if (!deps.jobs.publishOutput)
        throw new Error('Artifact output fencing unavailable');
      await deps.jobs.publishOutput(ctx, job.id, job.claimToken, (objectId) =>
        deps.storage.put({
          organizationId: ctx.organizationId,
          objectId,
          body: bytes,
          contentType,
        }),
      );
    } catch (error) {
      const attempts = helpers.job.attempts ?? job.attempts;
      const maxAttempts = helpers.job.max_attempts ?? 25;
      if (attempts >= maxAttempts) {
        await deps.jobs.fail(
          ctx,
          job.id,
          job.claimToken,
          error instanceof Error ? error.message : 'Artifact generation failed',
        );
        return;
      }
      await deps.jobs.release(ctx, job.id, job.claimToken);
      throw error;
    }
  };
}
