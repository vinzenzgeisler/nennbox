import { loadPortalPassengerNames } from './driver-portal-participant-names.js';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { entryStatusCategory } from './entry-status-category.js';
import { entryNotes } from './schema/entry-admin.js';
import { projectStartNumber } from '@nennbox/core';
import type { RequestContext } from '@nennbox/core';
import { loadPortalChangeView } from './driver-portal-change-view.js';
import { entries, people, vehicles } from './schema/entries.js';
import { events, eventClasses } from './schema/organization.js';
import { invoices, organizationPaymentRecipients } from './schema/billing.js';
import { eventEntryDocumentTypes, entryDocuments } from './schema/documents.js';
import { emailOutbox } from './mail-schema.js';
import { loadStepUpChallenge } from './participant-step-up-challenge.js';
import type { Database } from './database.js';
import type { createDriverPortalAccess } from './driver-portal-access.js';
/** Uploaded names are user input: drop control and bidi/format characters before display. */
export const displayFileName = (name: string) =>
  name
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim() || '–';
export function createDriverPortalView(
  db: Database,
  session: ReturnType<typeof createDriverPortalAccess>['session'],
) {
  return {
    async view(ctx: RequestContext, token: string) {
      const access = await session(ctx, token);
      if (!access) return null;
      const [event] = await db
        .select({
          name: events.name,
          status: events.status,
          startsOn: events.startsOn,
          endsOn: events.endsOn,
        })
        .from(events)
        .where(
          and(
            eq(events.organizationId, ctx.organizationId),
            eq(events.id, access.eventId),
          ),
        )
        .limit(1);
      if (!event) return null;
      const rows = await db
        .select({
          id: entries.id,
          driverFirstName: people.firstName,
          driverLastName: people.lastName,
          className: eventClasses.name,
          status: entries.acceptanceStatus,
          statusCategory: entryStatusCategory(),
          statusLabelDe: sql<
            string | null
          >`(select s.value->'labels'->>'de' from entry_workflow_revision r cross join lateral jsonb_array_elements(r.workflow->'statuses') s(value) where r.organization_id = ${entries.organizationId} and r.id = ${entries.workflowRevisionId} and coalesce(s.value->>'id', s.value->>'key') = ${entries.acceptanceStatus})`,
          waitlistPosition: entries.waitlistPosition,
          startNumber: entries.assignedStartNumber,
          assignedStartNumber: entries.assignedStartNumber,
          requestedStartNumber: entries.requestedStartNumber,
          vehicleMake: vehicles.make,
          vehicleModel: vehicles.model,
        })
        .from(entries)
        .innerJoin(
          people,
          and(
            eq(people.organizationId, entries.organizationId),
            eq(people.id, entries.driverPersonId),
          ),
        )
        .innerJoin(
          eventClasses,
          and(
            eq(eventClasses.organizationId, entries.organizationId),
            eq(eventClasses.id, entries.classId),
          ),
        )
        .innerJoin(
          vehicles,
          and(
            eq(vehicles.organizationId, entries.organizationId),
            eq(vehicles.id, entries.vehicleId),
          ),
        )
        .where(
          and(
            eq(entries.organizationId, ctx.organizationId),
            eq(entries.eventId, access.eventId),
            eq(entries.registrationGroupId, access.groupId),
            isNull(entries.deletedAt),
          ),
        );
      const types = await db
        .select({
          key: eventEntryDocumentTypes.key,
          name: eventEntryDocumentTypes.name,
          required: eventEntryDocumentTypes.required,
          hint: eventEntryDocumentTypes.hint,
        })
        .from(eventEntryDocumentTypes)
        .where(
          and(
            eq(eventEntryDocumentTypes.organizationId, ctx.organizationId),
            eq(eventEntryDocumentTypes.eventId, access.eventId),
            eq(eventEntryDocumentTypes.enabled, true),
          ),
        );
      const docs = rows.length
        ? await db
            .select({
              entryId: entryDocuments.entryId,
              typeKey: entryDocuments.typeKey,
              status: entryDocuments.status,
              rejectionReason: entryDocuments.rejectionReason,
              uploadedAt: entryDocuments.uploadedAt,
              fileName: entryDocuments.fileName,
              validUntil: entryDocuments.validUntil,
            })
            .from(entryDocuments)
            .where(
              and(
                eq(entryDocuments.organizationId, ctx.organizationId),
                inArray(
                  entryDocuments.entryId,
                  rows.map((r) => r.id),
                ),
              ),
            )
            .orderBy(
              sql`${entryDocuments.uploadedAt} desc`,
              sql`${entryDocuments.id} desc`,
            )
        : [];
      const notes = rows.length
        ? await db
            .select({
              id: entryNotes.id,
              entryId: entryNotes.entryId,
              body: entryNotes.body,
              createdAt: entryNotes.createdAt,
            })
            .from(entryNotes)
            .where(
              and(
                eq(entryNotes.organizationId, ctx.organizationId),
                eq(entryNotes.visibility, 'driver'),
                inArray(
                  entryNotes.entryId,
                  rows.map((row) => row.id),
                ),
              ),
            )
            .orderBy(sql`${entryNotes.createdAt} desc`, entryNotes.id)
        : [];
      const messages = await db
        .select({
          subject: sql<string>`${emailOutbox.variables}->>'subject'`,
          body: sql<string>`${emailOutbox.variables}->>'body'`,
          sentAt: emailOutbox.sentAt,
        })
        .from(emailOutbox)
        .where(
          and(
            eq(emailOutbox.organizationId, ctx.organizationId),
            eq(emailOutbox.eventId, access.eventId),
            eq(emailOutbox.registrationGroupId, access.groupId),
            eq(emailOutbox.templateKey, 'message-campaign'),
            eq(emailOutbox.status, 'sent'),
          ),
        )
        .orderBy(sql`${emailOutbox.sentAt} desc`)
        .limit(30);
      const [invoice] = await db
        .select({
          invoiceId: invoices.id,
          status: invoices.status,
          paidAt: invoices.paidAt,
          totalCents: invoices.totalCents,
          paidCents: sql<number>`coalesce((select sum(p.amount_cents) from invoice_payment p where p.organization_id = invoice.organization_id and p.invoice_id = invoice.id), 0)::int`,
          currency: invoices.currency,
          paymentReference: invoices.paymentReference,
        })
        .from(invoices)
        .where(
          and(
            eq(invoices.organizationId, ctx.organizationId),
            eq(invoices.registrationGroupId, access.groupId),
          ),
        )
        .limit(1);
      const [recipient] = await db
        .select({
          accountName: organizationPaymentRecipients.accountName,
          iban: organizationPaymentRecipients.iban,
          bic: organizationPaymentRecipients.bic,
        })
        .from(organizationPaymentRecipients)
        .where(
          eq(organizationPaymentRecipients.organizationId, ctx.organizationId),
        )
        .limit(1);
      const change = await loadPortalChangeView(
        db,
        ctx,
        access.eventId,
        access.groupId,
        rows.map((row) => row.id),
        access.stepUpValid,
      );
      const passengers = access.stepUpValid
        ? await loadPortalPassengerNames(db, ctx.organizationId, access.groupId)
        : undefined;
      return {
        eventName: event.name,
        eventStatus: event.status,
        startsOn: event.startsOn,
        endsOn: event.endsOn,
        entries: rows.map((row) => ({
          id: row.id,
          driverName: `${row.driverFirstName} ${row.driverLastName}`,
          className: row.className,
          status: row.status,
          statusCategory: row.statusCategory,
          statusLabelDe: row.statusLabelDe,
          waitlistPosition:
            row.statusCategory === 'waitlisted' ? row.waitlistPosition : null,
          notes: notes
            .filter((note) => note.entryId === row.id)
            .map((note) => ({
              id: note.id,
              body: note.body,
              createdAt: note.createdAt.toISOString(),
            })),
          values: change.values[row.id] ?? {},
          ...(passengers ? { passengers } : {}),
          startNumber: row.startNumber,
          requestedStartNumber: row.requestedStartNumber,
          ...projectStartNumber(row),
          vehicle: `${row.vehicleMake} ${row.vehicleModel}`,
          documents: types.map((type) => {
            const doc = docs.find(
              (d) => d.entryId === row.id && d.typeKey === type.key,
            );
            return {
              ...type,
              status: doc?.status ?? 'missing',
              fileName: doc ? displayFileName(doc.fileName) : null,
              uploadedAt: doc?.uploadedAt.toISOString() ?? null,
              validUntil: doc?.validUntil ?? null,
              rejectionReason: doc?.rejectionReason ?? null,
            };
          }),
        })),
        messages: messages.map((m) => ({
          subject: m.subject,
          body: m.body,
          sentAt: m.sentAt?.toISOString() ?? null,
        })),
        payment: invoice
          ? {
              ...invoice,
              paidCents: Number(invoice.paidCents),
              paidAt: invoice.paidAt?.toISOString() ?? null,
              accountName: recipient?.accountName ?? null,
              iban: recipient?.iban ?? null,
              bic: recipient?.bic ?? null,
            }
          : null,
        changeRights: change.rights,
        healthConsent: change.healthConsent,
        healthLocked: change.healthLocked,
        stepUpLocked: change.stepUpLocked,
        /** Which question unlocks the protected data (kind only, never a value). */
        stepUpChallenge: access.stepUpValid
          ? null
          : await loadStepUpChallenge(db, ctx.organizationId, access),
        lockedFields: change.lockedFields,
        changes: change.changes,
        /** For the route only (it renews the cookie and drops this from the answer). */
        sessionRenewal: access.sessionRenewal,
      };
    },
  };
}
