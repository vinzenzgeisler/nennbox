import { describe, expect, it } from 'vitest';
import { createDatabase } from '../../database-service.js';
import { seedPaths } from '../../entry-status-path-fixture.js';
import { createEntryTransitionMethod } from '../../entry-transition-method.js';
import {
  queueEntryNotification,
  queueInvoiceNotification,
} from './participant-notification-mail.js';
import { createInvoicePaymentRepository } from '../../payments/billing-payments.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)(
  'participant notifications: two-organization transactional outbox',
  () => {
    it('uses categories, registration language, unique events and tenant-scoped recipients without private data', async () => {
      const { db, pool } = await createDatabase(url!);
      const a = await seedPaths(db, pool, 'notify-a', { max: null });
      const b = await seedPaths(db, pool, 'notify-b', { max: null });
      try {
        await pool.query(
          "UPDATE person SET email='a@example.test' WHERE id=$1",
          [a.person.id],
        );
        await pool.query(
          "UPDATE person SET email='b@example.test' WHERE id=$1",
          [b.person.id],
        );
        await pool.query(
          "UPDATE registration_group SET blood_group='PRIVATE-HEALTH', emergency_contact_name='PRIVATE-CONTACT' WHERE id=$1",
          [a.group.id],
        );
        await pool.query(
          "INSERT INTO consent_evidence(organization_id,event_id,registration_group_id,text_key,text_version,language,text_hash,accepted_at) VALUES($1,$2,$3,'participation','1','en',repeat('a',64),now())",
          [a.org.id, a.event.id, a.group.id],
        );
        const first = await a.addEntry('pending');
        const foreign = await b.addEntry('pending');
        const transition = createEntryTransitionMethod(db).transition;
        await transition(
          a.ctx,
          first,
          'acceptance',
          'pending',
          'ok-1',
          'office',
          'internal private reason',
        );
        // Retry cannot change state or add a duplicate mail.
        expect(
          await transition(
            a.ctx,
            first,
            'acceptance',
            'pending',
            'ok-1',
            'office',
            'retry',
          ),
        ).toBeNull();
        // Same accepted category but a misleading status ID must not re-notify.
        await transition(
          a.ctx,
          first,
          'acceptance',
          'ok-1',
          'rejected',
          'office',
          'rename',
        );
        await transition(
          a.ctx,
          first,
          'acceptance',
          'rejected',
          'gone-r',
          'office',
          'internal rejection',
        );
        await transition(
          a.ctx,
          first,
          'acceptance',
          'gone-r',
          'ok-1',
          'office',
          'restore',
        );
        expect(
          await transition(
            a.ctx,
            foreign,
            'acceptance',
            'pending',
            'ok-1',
            'office',
            'foreign',
          ),
        ).toBeNull();
        await db.transaction(async (tx) => {
          await queueEntryNotification(tx, a.org.id, foreign, {
            templateKey: 'document-rejected',
            idempotencyKey: 'foreign-doc',
            reason: 'wrong tenant',
          });
          await queueEntryNotification(tx, a.org.id, first, {
            templateKey: 'document-rejected',
            idempotencyKey: 'doc-1',
            reason: 'Photo unreadable',
          });
          await queueEntryNotification(tx, a.org.id, first, {
            templateKey: 'document-rejected',
            idempotencyKey: 'doc-1',
            reason: 'Photo unreadable',
          });
        });
        const mails = (
          await pool.query(
            'SELECT template_key,locale,recipient,variables FROM email_outbox WHERE organization_id=$1 ORDER BY created_at,id',
            [a.org.id],
          )
        ).rows;
        expect(mails.filter((m) => m.template_key === 'accepted')).toHaveLength(
          2,
        );
        expect(mails.filter((m) => m.template_key === 'rejected')).toHaveLength(
          1,
        );
        expect(
          mails.filter((m) => m.template_key === 'document-rejected'),
        ).toHaveLength(1);
        for (const mail of mails) {
          expect(mail.locale).toBe('en');
          expect(mail.recipient).toBe('a@example.test');
          expect(mail.variables.portalUrl).toContain('/my-entry');
          expect(JSON.stringify(mail.variables)).not.toMatch(
            /PRIVATE|internal/,
          );
        }
        expect(
          mails.find((m) => m.template_key === 'document-rejected')?.variables
            .reason,
        ).toBe('Photo unreadable');
        expect(
          (
            await pool.query(
              'SELECT id FROM email_outbox WHERE organization_id=$1',
              [b.org.id],
            )
          ).rows,
        ).toHaveLength(0);
      } finally {
        await a.cleanup();
        await b.cleanup();
        await pool.end();
      }
    });

    it('queues bank payment and refund mails atomically, rejects foreign invoices and rolls back mail with business data', async () => {
      const { db, pool } = await createDatabase(url!);
      const a = await seedPaths(db, pool, 'payment-notify-a', { max: null });
      const b = await seedPaths(db, pool, 'payment-notify-b');
      try {
        await pool.query(
          "UPDATE person SET email='payer@example.test' WHERE id=$1",
          [a.person.id],
        );
        const invoice = (
          await pool.query(
            "INSERT INTO invoice(organization_id,event_id,registration_group_id,payment_reference,total_cents,currency,status) VALUES($1,$2,$3,'REF-1',5000,'EUR','open') RETURNING id",
            [a.org.id, a.event.id, a.group.id],
          )
        ).rows[0].id as string;
        const payments = createInvoicePaymentRepository(db);
        expect(
          await payments.record(b.ctx, invoice, 5000, 'cashier', 'foreign'),
        ).toBeNull();
        const receipt = await payments.record(
          a.ctx,
          invoice,
          5000,
          'cashier',
          'bank receipt',
        );
        expect(receipt).toBeTruthy();
        await db.transaction(async (tx) => {
          await queueInvoiceNotification(tx, a.org.id, invoice, {
            templateKey: 'refund',
            idempotencyKey: 'refund-test',
            amountCents: 1000,
          });
          await queueInvoiceNotification(tx, a.org.id, invoice, {
            templateKey: 'refund',
            idempotencyKey: 'refund-test',
            amountCents: 1000,
          });
        });
        await expect(
          db.transaction(async (tx) => {
            await queueInvoiceNotification(tx, a.org.id, invoice, {
              templateKey: 'refund',
              idempotencyKey: 'rollback',
              amountCents: 1000,
            });
            throw new Error('rollback');
          }),
        ).rejects.toThrow('rollback');
        const rows = (
          await pool.query(
            'SELECT template_key,variables FROM email_outbox WHERE organization_id=$1',
            [a.org.id],
          )
        ).rows;
        expect(rows).toHaveLength(2);
        expect(rows.map((r) => r.template_key).sort()).toEqual([
          'payment-received',
          'refund',
        ]);
        expect(
          rows.find((r) => r.template_key === 'payment-received')?.variables
            .amount,
        ).toContain('50');
      } finally {
        await a.cleanup();
        await b.cleanup();
        await pool.end();
      }
    });
  },
);
