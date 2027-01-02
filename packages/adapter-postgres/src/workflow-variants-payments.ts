import { expect } from 'vitest';
import { bankLineHashes } from '@nennbox/core';
import { creditLine } from './payments/bank/bank-reconciliation-fixture.js';
import { createBankStatementRepository } from './payments/bank/bank-reconciliation.js';
import { createCashDeskRepository } from './payments/cash/cash-desk.js';
import { createCheckoutRepository } from './payments/payment-checkouts.js';
import { createInvoicePaymentRepository } from './payments/billing-payments.js';
import { createPaymentRefundRepository } from './payments/payment-refunds.js';
import { loadPaymentSettings } from './payments/payment-settings.js';
import { fee, type VariantFixture } from './workflow-variants-fixture.js';

export async function payVariant(f: VariantFixture, invoiceId: string) {
  const manual = createInvoicePaymentRepository(f.db);
  expect(
    await manual.record(
      f.ctx,
      crypto.randomUUID(),
      fee,
      'office',
      'missing invoice',
    ),
  ).toBeNull();
  const settings = await loadPaymentSettings(f.db, f.org.id, f.event.id);
  expect(settings).toMatchObject({
    onlineEnabled: f.variant.method === 'online',
    bankTransfer: f.variant.method === 'transfer',
    onSite: f.variant.method === 'cash',
  });
  let paymentId: string;
  let providerPaymentId: string | undefined;
  if (f.variant.method === 'online') {
    const checkout = createCheckoutRepository(f.db);
    const event = {
      id: 'evt-' + crypto.randomUUID(),
      organizationId: f.ctx.organizationId,
      invoiceId,
      type: 'succeeded' as const,
      amountCents: fee,
      currency: 'EUR',
      paymentId: 'pi-' + crypto.randomUUID(),
    };
    providerPaymentId = event.paymentId;
    expect(await checkout.applyProviderEvent(event)).toBe('applied');
    expect(
      await Promise.all([
        checkout.applyProviderEvent(event),
        checkout.applyProviderEvent(event),
      ]),
    ).toEqual(['duplicate', 'duplicate']);
    paymentId = (
      await f.pool.query(
        'SELECT id FROM invoice_payment WHERE organization_id=$1 AND invoice_id=$2 AND provider_payment_id=$3 AND amount_cents>0',
        [f.org.id, invoiceId, providerPaymentId],
      )
    ).rows[0].id;
  } else if (f.variant.method === 'transfer') {
    const bank = createBankStatementRepository(f.db);
    const line = creditLine({
      amountCents: fee,
      remittance: invoiceId,
      bankReference: crypto.randomUUID(),
    });
    const input = {
      format: 'csv' as const,
      lines: [line],
      hashes: bankLineHashes([line]),
      skipped: 0,
      actor: 'office',
    };
    expect(await bank.importLines(f.ctx, f.event.id, input)).toMatchObject({
      added: 1,
      duplicates: 0,
    });
    expect(await bank.importLines(f.ctx, f.event.id, input)).toMatchObject({
      added: 0,
      duplicates: 1,
    });
    const lineId = (
      await f.pool.query(
        'SELECT id FROM bank_statement_line WHERE organization_id=$1 AND event_id=$2 AND line_hash=$3',
        [f.org.id, f.event.id, input.hashes[0]],
      )
    ).rows[0].id as string;
    const booking = await bank.confirm(f.ctx, f.event.id, lineId, {
      invoiceId,
      actor: 'office',
    });
    expect(booking).toMatchObject({ ok: true });
    if (!booking.ok || !booking.paymentId)
      throw new Error('Missing bank booking');
    paymentId = booking.paymentId;
    expect(
      await bank.confirm(f.ctx, f.event.id, lineId, {
        invoiceId,
        actor: 'office',
      }),
    ).toMatchObject({ ok: false, reason: 'already_resolved' });
  } else {
    const cash = createCashDeskRepository(f.db);
    const session = await cash.open(
      f.ctx,
      f.event.id,
      'office',
      'Variant till',
    );
    const input = {
      invoiceId,
      method: 'cash' as const,
      expectedOpenCents: fee,
    };
    const result = await cash.book(
      f.ctx,
      f.event.id,
      session.id,
      'office',
      input,
    );
    paymentId = result.paymentId;
    await expect(
      cash.book(f.ctx, f.event.id, session.id, 'office', input),
    ).rejects.toThrow('conflict');
  }
  return { paymentId, providerPaymentId };
}

export async function refundVariant(
  f: VariantFixture,
  invoiceId: string,
  receipt: Awaited<ReturnType<typeof payVariant>>,
) {
  if (receipt.providerPaymentId) {
    const refunds = createPaymentRefundRepository(f.db);
    const input = {
      invoiceId,
      providerPaymentId: receipt.providerPaymentId,
      providerRefundId: 're-' + crypto.randomUUID(),
      refundableCents: fee,
      currency: 'EUR',
      amountCents: fee,
      actor: 'quality-gate',
      reason: 'Confirmed refund',
    };
    expect(await refunds.recordRefund(f.ctx, input)).toBe('recorded');
    expect(await refunds.recordRefund(f.ctx, input)).toBe('duplicate');
  } else {
    const manual = createInvoicePaymentRepository(f.db);
    const input = {
      paymentId: receipt.paymentId,
      amountCents: fee,
      actor: 'office',
      reason: 'Confirmed refund',
      idempotencyKey: crypto.randomUUID(),
    };
    if (!manual.refundManual) throw new Error('Missing manual refund port');
    const refund = await manual.refundManual(f.ctx, input);
    expect(refund).toMatchObject({
      amountCents: -fee,
      reversesPaymentId: receipt.paymentId,
    });
    expect(await manual.refundManual(f.ctx, input)).toEqual(refund);
    expect(
      await manual.refundManual(f.ctx, {
        ...input,
        idempotencyKey: crypto.randomUUID(),
        amountCents: 1,
      }),
    ).toBeNull();
  }
  if (f.variant.method === 'cash') {
    const till = await createCashDeskRepository(f.db).list(
      f.ctx,
      f.event.id,
      'office',
    );
    expect(till?.sessions).toHaveLength(1);
    expect(till!.sessions[0]!.cashCents).toBe(0);
  }
}
