import { and, eq, sql } from 'drizzle-orm';
import { runMigrations } from 'graphile-worker';
import type { Hono } from 'hono';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createDatabase,
  createPaymentRefundRepository,
  driverPortalAuditEvents,
  driverPortalLinks,
  driverPortalSessions,
  emailOutbox,
  entries,
  eventClasses,
  events,
  invoicePayments,
  invoices,
  migrate,
  organizations,
  organizationMemberships,
  participantMailTokens,
  userIdentities,
  people,
  registrationGroups,
  vehicles,
  type Database,
} from '@nennbox/adapter-postgres';
import {
  createRequestContext,
  organizationId,
  permissionsForRole,
  type PaymentProvider,
  type PaymentProviderEvent,
  type RequestContext,
} from '@nennbox/core';
import { createProductApi } from './product.js';

const databaseUrl = process.env.NENNBOX_TEST_DATABASE_URL;
const remote = { incoming: { socket: { remoteAddress: '203.0.113.9' } } };

describe.skipIf(!databaseUrl)(
  'archived events: portal bookkeeping and accounting (PostgreSQL, HTTP)',
  { timeout: 120_000 },
  () => {
    let db: Database;
    let end: () => Promise<void>;
    let app: Hono;
    let org: string;
    let eventId: string;
    let slug: string;
    let groupId: string;
    let invoiceId: string;
    const suffix = crypto.randomUUID().slice(0, 8);
    const email = `ada+${suffix}@example.test`;
    let nextWebhook: PaymentProviderEvent | null = null;

    const call = (
      method: string,
      path: string,
      body?: unknown,
      headers: Record<string, string> = {},
    ) =>
      app.request(
        path,
        {
          method,
          headers: {
            'x-test-tenant': org,
            ...(body === undefined
              ? {}
              : { 'content-type': 'application/json' }),
            ...headers,
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        },
        remote,
      );
    const linksFor = () =>
      db
        .select()
        .from(driverPortalLinks)
        .where(eq(driverPortalLinks.organizationId, org));
    const mails = () =>
      db
        .select()
        .from(emailOutbox)
        .where(
          and(
            eq(emailOutbox.organizationId, org),
            eq(emailOutbox.templateKey, 'driver-portal-link'),
          ),
        );
    const tokenOf = (mail: { variables: Record<string, unknown> }) =>
      new URLSearchParams(
        new URL(String(mail.variables.linkUrl)).hash.slice(1),
      ).get('token')!;

    beforeAll(async () => {
      await migrate(databaseUrl!);
      await runMigrations({ connectionString: databaseUrl! });
      const created = await createDatabase(databaseUrl!);
      db = created.db;
      end = () => created.pool.end();
      const [row] = await db
        .insert(organizations)
        .values({
          slug: `archived-portal-${suffix}`,
          name: 'Archived portal',
          timezone: 'UTC',
          locale: 'de',
          currency: 'EUR',
          mailFrom: 'club@example.test',
          mailReplyTo: 'reply@example.test',
        })
        .returning();
      org = row!.id;
      const [identity] = await db
        .insert(userIdentities)
        .values({ issuer: 'https://id.test', subject: 'admin' })
        .onConflictDoUpdate({
          target: [userIdentities.issuer, userIdentities.subject],
          set: { subject: 'admin' },
        })
        .returning();
      await db.insert(organizationMemberships).values({
        organizationId: org,
        userIdentityId: identity!.id,
        role: 'admin',
      });
      slug = `archive-${suffix}`;
      const [event] = await db
        .insert(events)
        .values({
          organizationId: org,
          slug,
          name: 'Archive Rally',
          startsOn: '2031-06-01',
          endsOn: '2031-06-02',
          status: 'open',
        })
        .returning();
      eventId = event!.id;
      const [klass] = await db
        .insert(eventClasses)
        .values({
          organizationId: org,
          eventId,
          name: 'GT',
          code: 'GT',
          vehicleType: 'car',
        })
        .returning();
      const [person] = await db
        .insert(people)
        .values({
          organizationId: org,
          firstName: 'Ada',
          lastName: 'Driver',
          email,
          emailNormalized: email,
        })
        .returning();
      const [vehicle] = await db
        .insert(vehicles)
        .values({ organizationId: org, make: 'Honda', model: 'RS' })
        .returning();
      const [group] = await db
        .insert(registrationGroups)
        .values({
          organizationId: org,
          eventId,
          personId: person!.id,
          contactEmail: email,
        })
        .returning();
      groupId = group!.id;
      await db.insert(entries).values({
        orgaCode: `ARCH-${suffix}`,
        organizationId: org,
        eventId,
        classId: klass!.id,
        registrationGroupId: groupId,
        driverPersonId: person!.id,
        vehicleId: vehicle!.id,
        verificationStatus: 'verified',
      });
      const [invoice] = await db
        .insert(invoices)
        .values({
          organizationId: org,
          eventId,
          registrationGroupId: groupId,
          totalCents: 4200,
          currency: 'EUR',
          paymentReference: `ARCH-${suffix}`,
        })
        .returning();
      invoiceId = invoice!.id;
      const context = (member: boolean): RequestContext =>
        createRequestContext({
          deploymentMode: 'cloud',
          organizationId: organizationId(org),
          ...(member
            ? { subject: { issuer: 'https://id.test', subject: 'admin' } }
            : {}),
          permissions: member
            ? new Set([...permissionsForRole('admin'), 'role:admin'])
            : new Set(),
          capabilities: new Set(),
          correlationId: crypto.randomUUID(),
        });
      const resolve =
        (member: boolean) =>
        async (request: Request): Promise<RequestContext | null> =>
          request.headers.get('x-test-tenant') === org ? context(member) : null;
      const provider = {
        verifyWebhook: async () => nextWebhook,
      } as unknown as PaymentProvider;
      app = createProductApi({
        db,
        edition: {
          deploymentMode: 'cloud',
          contexts: { public: resolve(false), member: resolve(true) },
        },
        paymentProvider: provider,
        canonicalOrigin: async () => 'https://club.example.test',
        mail: {
          configuration: async () =>
            ({
              from: 'club@example.test',
              replyTo: 'reply@example.test',
            }) as never,
        },
      });
    });

    afterAll(async () => {
      if (!db) return;
      try {
        await db.transaction(async (tx) => {
          await tx.execute(
            sql`select set_config('app.event_maintenance','on',true)`,
          );
          await tx
            .delete(emailOutbox)
            .where(eq(emailOutbox.organizationId, org));
          await tx.delete(events).where(eq(events.organizationId, org));
          await tx.delete(organizations).where(eq(organizations.id, org));
        });
      } finally {
        await end();
      }
    });

    it('keeps portal requests, redemption, logout and revocation correct across archival', async () => {
      // Live: the known address gets a link, the unknown one does not.
      const unknown = await call('POST', '/public/driver-portal/request', {
        eventSlug: slug,
        email: 'nobody@example.test',
      });
      const known = await call('POST', '/public/driver-portal/request', {
        eventSlug: slug,
        email,
      });
      expect(known.status).toBe(unknown.status);
      expect(await known.json()).toEqual(await unknown.json());
      expect(await mails()).toHaveLength(1);
      const pendingToken = tokenOf((await mails())[0]!);
      // A live session issued before archival (for the logout/revoke assertions).
      // #291 dedupes re-requests within a minute per group, so age the first
      // token to make the second request mint a distinct link.
      await db.execute(
        sql`update participant_mail_token set created_at = now() - interval '2 minutes'
          where organization_id = ${org}`,
      );
      await call('POST', '/public/driver-portal/request', {
        eventSlug: slug,
        email,
      });
      const issued = (await mails()).map(tokenOf);
      const sessionToken = issued.find((t) => t !== pendingToken)!;
      const redeemed = await call('POST', '/public/driver-portal/redeem', {
        token: sessionToken,
      });
      expect(redeemed.status).toBe(200);
      const cookie = String(redeemed.headers.get('set-cookie')).split(';')[0]!;
      expect(
        (await call('GET', '/public/driver-portal', undefined, { cookie }))
          .status,
      ).toBe(200);

      await db.execute(
        sql`update event set status = 'archived' where id = ${eventId}`,
      );

      // 1. Enumeration: identical answer, and NO write at all for either address.
      const linkCount = (await linksFor()).length;
      const mailCount = (await mails()).length;
      const answers = [];
      for (const address of [email, 'nobody@example.test', email.toUpperCase()])
        answers.push(
          await call('POST', '/public/driver-portal/request', {
            eventSlug: slug,
            email: address,
          }),
        );
      for (const answer of answers) {
        expect(answer.status).toBe(answers[0]!.status);
        expect(answer.status).toBeLessThan(300);
      }
      const bodies = await Promise.all(answers.map((a) => a.json()));
      expect(bodies[1]).toEqual(bodies[0]);
      expect(bodies[2]).toEqual(bodies[0]);
      expect(await linksFor()).toHaveLength(linkCount);
      expect(await mails()).toHaveLength(mailCount);

      // 2. Redeem of a link issued before archival: uniform rejection, no 500, link untouched.
      const rejected = await call('POST', '/public/driver-portal/redeem', {
        token: pendingToken,
      });
      expect(rejected.status).toBe(404);
      const rejectedBody = await rejected.json();
      expect(rejectedBody).toEqual({ error: 'Link unavailable' });
      expect(
        (await linksFor()).filter((link) => link.consumedAt !== null),
        // #291: personal mail tokens never touch the legacy link table.
      ).toHaveLength(0);
      expect(
        (
          await db
            .select()
            .from(participantMailTokens)
            .where(eq(participantMailTokens.organizationId, org))
        ).filter((token) => token.revokedAt !== null),
      ).toHaveLength(0);
      const unknownToken = await call('POST', '/public/driver-portal/redeem', {
        token: 'x'.repeat(43),
      });
      expect(unknownToken.status).toBe(rejected.status);
      expect(await unknownToken.json()).toEqual(rejectedBody);

      // 3. Logout (session revocation) always works, with its audit record.
      const logout = await call(
        'POST',
        '/public/driver-portal/logout',
        {},
        {
          cookie,
        },
      );
      expect(logout.status).toBe(200);
      const [session] = await db
        .select()
        .from(driverPortalSessions)
        .where(eq(driverPortalSessions.organizationId, org));
      expect(session!.revokedAt).not.toBeNull();
      expect(
        (
          await db
            .select()
            .from(driverPortalAuditEvents)
            .where(eq(driverPortalAuditEvents.organizationId, org))
        ).filter((event) => event.action === 'logout'),
        // #291 additionally audits every redeem of a personal mail link.
      ).toHaveLength(1);
      expect(
        (await call('GET', '/public/driver-portal', undefined, { cookie }))
          .status,
      ).not.toBe(200);

      // 4. Link invalidation is a security operation; nothing else may change.
      // #291: personal mail tokens carry the legacy link table's role.
      await db.execute(
        sql`update participant_mail_token set revoked_at = now()
          where organization_id = ${org} and revoked_at is null`,
      );
      await expect(
        db.execute(
          sql`update participant_mail_token set expires_at = expires_at + interval '1 day'
            where organization_id = ${org}`,
        ),
      ).rejects.toMatchObject({ cause: { code: '55000' } });
      await expect(
        db.execute(
          sql`update driver_portal_session set expires_at = expires_at + interval '1 day'
            where organization_id = ${org}`,
        ),
      ).rejects.toMatchObject({ cause: { code: '55000' } });
    });

    it('books late provider payments, manual payments and refunds on an archived event', async () => {
      const [state] = (
        await db.execute<{ status: string }>(
          sql`select status from event where id = ${eventId}`,
        )
      ).rows;
      expect(state!.status).toBe('archived');
      nextWebhook = {
        id: `evt_${suffix}`,
        organizationId: organizationId(org),
        invoiceId,
        type: 'succeeded',
        amountCents: 4200,
        currency: 'eur',
        paymentId: `pi_${suffix}`,
      } as PaymentProviderEvent;
      const webhook = () =>
        call(
          'POST',
          '/webhooks/stripe',
          { any: 'payload' },
          { 'stripe-signature': 't=1,v1=ok' },
        );
      const first = await webhook();
      expect(first.status).toBe(200);
      expect(await first.json()).toMatchObject({ received: true });
      const replay = await webhook();
      expect(replay.status).toBe(200);
      expect(await replay.json()).toMatchObject({ duplicate: true });
      const payments = await db
        .select()
        .from(invoicePayments)
        .where(eq(invoicePayments.invoiceId, invoiceId));
      expect(payments.map((p) => p.amountCents)).toEqual([4200]);
      const [invoice] = await db
        .select()
        .from(invoices)
        .where(eq(invoices.id, invoiceId));
      expect(invoice!.status).toBe('paid');
      // Visible to the office: the event audit names the late booking.
      const audit = await db.execute<{ action: string }>(
        sql`select action from event_lifecycle_audit
          where organization_id = ${org} and event_id = ${eventId}
          and action = 'late_payment_booked'`,
      );
      expect(audit.rows).toHaveLength(1);

      // Office accounting continues over HTTP: manual payment, manual refund.
      const manual = await call(
        'POST',
        `/admin/invoices/${invoiceId}/payments`,
        { amountCents: 1000, reason: 'Bank transfer' },
      );
      expect(manual.status, JSON.stringify(await manual.clone().json())).toBe(
        201,
      );
      const [bank] = await db
        .select()
        .from(invoicePayments)
        .where(
          and(
            eq(invoicePayments.invoiceId, invoiceId),
            eq(invoicePayments.amountCents, 1000),
          ),
        );
      const refund = await call(
        'POST',
        `/admin/payments/${bank!.id}/manual-refunds`,
        {
          amountCents: 400,
          reason: 'Late refund',
          idempotencyKey: crypto.randomUUID(),
        },
      );
      expect(refund.status, JSON.stringify(await refund.clone().json())).toBe(
        201,
      );
      // Provider refund booking (the ledger side of an executed refund).
      const refunds = createPaymentRefundRepository(db);
      const ctx = createRequestContext({
        deploymentMode: 'cloud',
        organizationId: organizationId(org),
        permissions: new Set(['payment:write']),
        capabilities: new Set(),
        correlationId: suffix,
      });
      const refundable = await refunds.getRefundable(
        ctx,
        invoiceId,
        `pi_${suffix}`,
      );
      expect(refundable?.refundableCents).toBe(4200);
      expect(
        await refunds.recordRefund(ctx, {
          ...refundable!,
          amountCents: 700,
          providerRefundId: `re_${suffix}`,
          actor: 'admin',
          reason: 'Late provider refund',
        }),
      ).toBe('recorded');
      const [after] = await db
        .select()
        .from(invoices)
        .where(eq(invoices.id, invoiceId));
      expect(after!.status).toBe('partially_paid');

      // Operational invoice data stays read-only.
      await expect(
        db.execute(
          sql`update invoice set total_cents = 1 where id = ${invoiceId}`,
        ),
      ).rejects.toMatchObject({ cause: { code: '55000' } });
    });
  },
);
