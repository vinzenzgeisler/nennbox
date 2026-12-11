import { createHash } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import type { PaymentReconciliationRepository, RequestContext, CsvColumnMapping, PaymentCandidate, BankTransaction, PaymentMatch } from '@racepilot/core';
import type { Database } from './database.js';
import { entries, people, registrationGroups } from './schema/entries.js';
import { events } from './schema/organization.js';
import { invoices, invoicePayments } from './schema/billing.js';
import { paymentStatementBookings, paymentStatementImports, organizationPaymentCsvMappings } from './schema/payment-reconciliation.js';

export function createPaymentReconciliationRepository(db: Database): PaymentReconciliationRepository {
  return {
    candidates: async (ctx: RequestContext, eventId: string): Promise<PaymentCandidate[]> => {
      const rows = await db.select({
        entryId: entries.id,
        registrationGroupId: registrationGroups.id,
        orgaCode: entries.orgaCode,
        firstName: people.firstName,
        lastName: people.lastName,
        expectedCents: invoices.totalCents,
        currency: invoices.currency,
        paymentReference: invoices.paymentReference,
        startsOn: events.startsOn,
        endsOn: events.endsOn,
        alreadyPaidCents: sql<number>`coalesce((select sum(p.amount_cents) from invoice_payment p where p.organization_id = ${entries.organizationId} and p.invoice_id = ${invoices.id}), 0)`,
      }).from(entries)
        .innerJoin(registrationGroups, and(eq(registrationGroups.organizationId, entries.organizationId), eq(registrationGroups.eventId, entries.eventId), eq(registrationGroups.id, entries.registrationGroupId)))
        .innerJoin(people, and(eq(people.organizationId, registrationGroups.organizationId), eq(people.id, registrationGroups.personId)))
        .innerJoin(invoices, and(eq(invoices.organizationId, entries.organizationId), eq(invoices.registrationGroupId, registrationGroups.id)))
        .innerJoin(events, and(eq(events.organizationId, entries.organizationId), eq(events.id, entries.eventId)))
        .where(and(eq(entries.organizationId, ctx.organizationId), eq(entries.eventId, eventId), sql`${entries.deletedAt} is null`));
      return rows.map((r) => ({ entryId: r.entryId, registrationGroupId: r.registrationGroupId, orgaCode: r.orgaCode, name: `${r.firstName} ${r.lastName}`, expectedCents: r.expectedCents, currency: r.currency, bookingDateFrom: String(r.startsOn), bookingDateTo: String(r.endsOn), paymentReference: r.paymentReference, alreadyPaidCents: Number(r.alreadyPaidCents ?? 0) }));
    },
    saveImport: async (ctx, eventId, format, rows) => db.transaction(async (tx) => {
      const [statement] = await tx.insert(paymentStatementImports).values({ organizationId: ctx.organizationId, eventId, format }).returning();
      if (!statement) throw new Error('Import konnte nicht angelegt werden');
      for (const { transaction, match } of rows) {
        const bookingHash = createHash('sha256').update([transaction.account ?? '', transaction.bookingDate, transaction.amountCents, transaction.creditorReference ?? transaction.reference].join('|')).digest('hex');
        await tx.insert(paymentStatementBookings).values({ organizationId: ctx.organizationId, importId: statement.id, bookingHash, bookingDate: transaction.bookingDate, amountCents: transaction.amountCents, currency: transaction.currency, confidence: match.confidence, reason: match.reason, entryId: match.entryId, registrationGroupId: match.registrationGroupId, paymentKind: match.paymentKind, state: 'pending' }).onConflictDoNothing({ target: [paymentStatementBookings.organizationId, paymentStatementBookings.bookingHash] });
      }
      const saved = await tx.select().from(paymentStatementBookings).where(and(eq(paymentStatementBookings.organizationId, ctx.organizationId), eq(paymentStatementBookings.importId, statement.id)));
      // A duplicate statement hash belongs to the earlier import; return those rows too without retaining source details.
      const hashes = rows.map(({ transaction }) => createHash('sha256').update([transaction.account ?? '', transaction.bookingDate, transaction.amountCents, transaction.creditorReference ?? transaction.reference].join('|')).digest('hex'));
      const persisted = await tx.select().from(paymentStatementBookings).where(and(eq(paymentStatementBookings.organizationId, ctx.organizationId), sql`${paymentStatementBookings.bookingHash} = any(${hashes})`));
      void saved;
      return { importId: statement.id, rows: persisted.map((r) => ({ id: r.id, bookingHash: r.bookingHash, bookingDate: String(r.bookingDate), amountCents: r.amountCents, currency: r.currency, confidence: r.confidence as PaymentMatch['confidence'], reason: r.reason, entryId: r.entryId, registrationGroupId: r.registrationGroupId, paymentKind: r.paymentKind as PaymentMatch['paymentKind'], state: r.state as 'pending' | 'confirmed' | 'ignored' })) };
    }),
    list: async (ctx, eventId) => {
      const rows = await db.select({ booking: paymentStatementBookings }).from(paymentStatementBookings).innerJoin(paymentStatementImports, and(eq(paymentStatementImports.organizationId, paymentStatementBookings.organizationId), eq(paymentStatementImports.id, paymentStatementBookings.importId))).where(and(eq(paymentStatementBookings.organizationId, ctx.organizationId), eq(paymentStatementImports.eventId, eventId))).orderBy(sql`${paymentStatementBookings.createdAt} desc`);
      return rows.map(({ booking: r }) => ({ id: r.id, bookingHash: r.bookingHash, bookingDate: String(r.bookingDate), amountCents: r.amountCents, currency: r.currency, confidence: r.confidence as PaymentMatch['confidence'], reason: r.reason, entryId: r.entryId, registrationGroupId: r.registrationGroupId, paymentKind: r.paymentKind as PaymentMatch['paymentKind'], state: r.state as 'pending' | 'confirmed' | 'ignored' }));
    },
    setAssignment: async (ctx, bookingId, entryId, registrationGroupId) => {
      const [booking] = await db.select({ id: paymentStatementBookings.id, eventId: paymentStatementImports.eventId }).from(paymentStatementBookings).innerJoin(paymentStatementImports, and(eq(paymentStatementImports.organizationId, paymentStatementBookings.organizationId), eq(paymentStatementImports.id, paymentStatementBookings.importId))).where(and(eq(paymentStatementBookings.organizationId, ctx.organizationId), eq(paymentStatementBookings.id, bookingId))).limit(1);
      if (!booking) return null;
      if (entryId && registrationGroupId) {
        const [valid] = await db.select({ id: entries.id }).from(entries).where(and(eq(entries.organizationId, ctx.organizationId), eq(entries.eventId, booking.eventId), eq(entries.id, entryId), eq(entries.registrationGroupId, registrationGroupId), sql`\${entries.deletedAt} is null`)).limit(1);
        if (!valid) return null;
      }
      const [r] = await db.update(paymentStatementBookings).set({ entryId, registrationGroupId, confidence: 'suggested', reason: 'Manuell durch Kassenwart zugeordnet.' }).where(and(eq(paymentStatementBookings.organizationId, ctx.organizationId), eq(paymentStatementBookings.id, bookingId), eq(paymentStatementBookings.state, 'pending'))).returning();
      return r ? { id: r.id, bookingHash: r.bookingHash, bookingDate: String(r.bookingDate), amountCents: r.amountCents, currency: r.currency, confidence: r.confidence as PaymentMatch['confidence'], reason: r.reason, entryId: r.entryId, registrationGroupId: r.registrationGroupId, paymentKind: r.paymentKind as PaymentMatch['paymentKind'], state: r.state as 'pending' | 'confirmed' | 'ignored' } : null;
    },
    setState: async (ctx, bookingId, state) => {
      const [r] = await db.update(paymentStatementBookings).set({ state }).where(and(eq(paymentStatementBookings.organizationId, ctx.organizationId), eq(paymentStatementBookings.id, bookingId), eq(paymentStatementBookings.state, 'pending'))).returning();
      return r ? { id: r.id, bookingHash: r.bookingHash, bookingDate: String(r.bookingDate), amountCents: r.amountCents, currency: r.currency, confidence: r.confidence as PaymentMatch['confidence'], reason: r.reason, entryId: r.entryId, registrationGroupId: r.registrationGroupId, paymentKind: r.paymentKind as PaymentMatch['paymentKind'], state: r.state as 'pending' | 'confirmed' | 'ignored' } : null;
    },
    invoiceForBooking: async (ctx, bookingId) => {
      const [row] = await db.select({ invoiceId: invoices.id }).from(paymentStatementBookings).innerJoin(invoices, and(eq(invoices.organizationId, paymentStatementBookings.organizationId), eq(invoices.registrationGroupId, paymentStatementBookings.registrationGroupId))).where(and(eq(paymentStatementBookings.organizationId, ctx.organizationId), eq(paymentStatementBookings.id, bookingId))).limit(1);
      return row?.invoiceId ?? null;
    },
    getCsvMapping: async (ctx) => {
      const [r] = await db.select({ mapping: organizationPaymentCsvMappings.mapping }).from(organizationPaymentCsvMappings).where(eq(organizationPaymentCsvMappings.organizationId, ctx.organizationId));
      return r?.mapping ?? null;
    },
    setCsvMapping: async (ctx, mapping: CsvColumnMapping) => {
      const [r] = await db.insert(organizationPaymentCsvMappings).values({ organizationId: ctx.organizationId, mapping }).onConflictDoUpdate({ target: organizationPaymentCsvMappings.organizationId, set: { mapping, updatedAt: new Date() } }).returning({ mapping: organizationPaymentCsvMappings.mapping });
      return r!.mapping;
    },
  };
}
