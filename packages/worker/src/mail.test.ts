import { createHmac } from 'node:crypto';
import { staticCanonicalOrigin } from '@nennbox/core';
import { describe, expect, it, vi } from 'vitest';
import {
  createMailOutboxTask,
  processMailOutboxJob,
  renderMailTemplate,
  defaultMailTemplate,
  type MailOutboxRepository,
  type MailOutboxRecord,
} from './mail.js';
import { organizationId } from '@nennbox/core';
import type {
  JobContext,
  MailAttachment,
  ObjectStorageProvider,
} from '@nennbox/core';
const ctx: JobContext = {
  deploymentMode: 'cloud',
  organizationId: organizationId('org-a'),
  jobId: 'job',
  correlationId: 'corr',
};
function setup(tenantId = 'org-a', overrides: Partial<MailOutboxRecord> = {}) {
  const row: MailOutboxRecord = {
    id: 'mail-1',
    organizationId: tenantId,
    eventId: null,
    templateKey: 'verification',
    templateVersion: 1,
    locale: 'en',
    recipient: 'person@example.test',
    idempotencyKey: 'key',
    variables: {
      recipientName: '<Sam>',
      verificationUrl: 'https://example.test/verify',
    },
    status: 'pending',
    attempts: 0,
    ...overrides,
  };
  let status: MailOutboxRecord['status'] = 'pending';
  let attempts = 0;
  let claims = 0;
  const deliveries: unknown[] = [];
  const repo: MailOutboxRepository = {
    get: async () => ({
      ...row,
      status,
      attempts,
    }),
    claim: async () => {
      if (status !== 'pending') return null;
      status = 'sending';
      claims++;
      return { ...row, status: 'sending', attempts };
    },
    template: async () => null,
    organizationMailConfig: async () => ({
      from: 'org@example.test',
      replyTo: null,
    }),
    finish: async (_ctx, _id, result) => {
      status =
        result.outcome === 'sent'
          ? 'sent'
          : result.outcome === 'failed'
            ? 'failed'
            : 'pending';
      attempts = result.attempts;
      deliveries.push(result);
    },
  };
  const mail = { send: vi.fn(async () => {}) };
  return {
    repo,
    repository: repo,
    mail,
    state: () => ({ status, attempts, claims, deliveries }),
  };
}
describe('mail outbox worker', () => {
  it('delivers support to the fixed recipient with the account reply address and escaped content', async () => {
    const h = setup('org-a', {
      templateKey: 'support-request',
      recipient: 'support@example.test',
      variables: {
        subject: 'NENNBOX Support: Help',
        body: '<script>bad</script>\nDetails',
        replyTo: 'member@example.test',
      },
    });
    h.repo.organizationMailConfig = async () => ({
      from: 'club@example.test',
      replyTo: 'office@example.test',
    });
    await processMailOutboxJob({
      ctx,
      outboxId: 'mail-1',
      deps: { repository: h.repo, mail: h.mail },
    });
    expect(h.mail.send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'support@example.test',
        from: 'club@example.test',
        replyTo: 'member@example.test',
        subject: 'NENNBOX Support: Help',
      }),
    );
    expect(h.mail.send).toHaveBeenCalledWith(
      expect.objectContaining({
        html: expect.stringContaining('&lt;script&gt;'),
      }),
    );
    expect(h.mail.send).not.toHaveBeenCalledWith(
      expect.objectContaining({
        html: expect.stringContaining('<script>'),
      }),
    );
    expect(h.state().status).toBe('sent');
  });
  it.each(['', 'member@example.test\r\nBcc: other@example.test'])(
    'does not deliver support with invalid reply-to %j',
    async (replyTo) => {
      const h = setup('org-a', {
        templateKey: 'support-request',
        variables: { subject: 'Help', body: 'Details', replyTo },
      });
      await processMailOutboxJob({
        ctx,
        outboxId: 'mail-1',
        deps: { repository: h.repo, mail: h.mail },
      });
      expect(h.mail.send).not.toHaveBeenCalled();
      expect(h.state().status).toBe('pending');
    },
  );
  it.each(['de', 'en'] as const)(
    'derives team tokens only in worker memory and binds delivery to the canonical origin in %s',
    async (locale) => {
      const tenantId = '11111111-1111-4111-8111-111111111111';
      const key = 'a'.repeat(64);
      const nonce = 'b'.repeat(43);
      const run = async (tokenKey: string | null = key) => {
        const h = setup(tenantId, {
          templateKey: 'team-invitation',
          locale,
          variables: {
            role: '<office>',
            invitationNonce: nonce,
            linkUrl: 'https://evil.test/invitation#token=not-trusted',
          },
        });
        await createMailOutboxTask({
          ...(tokenKey ? { invitationTokenKey: tokenKey } : {}),
          deploymentMode: 'cloud',
          getOrganization: async () => ({ status: 'active' }),
          repository: h.repo,
          mail: h.mail,
          canonicalOrigin: async () => 'https://example.test',
        })(
          {
            type: 'mail.outbox',
            schemaVersion: 1,
            organizationId: tenantId,
            correlationId: 'c',
            payload: { outboxId: 'mail-1' },
          },
          { job: { id: 'j' } },
        );
        return h;
      };
      const sent = await run();
      const token = createHmac('sha256', Buffer.from(key, 'hex'))
        .update(nonce)
        .digest('base64url');
      expect(sent.mail.send).toHaveBeenCalledWith(
        expect.objectContaining({
          text: expect.stringContaining(
            `https://example.test/invitation#token=${token}`,
          ),
          html: expect.stringContaining('&lt;office&gt;'),
        }),
      );
      await expect(run(null)).rejects.toThrow(/token key/);
    },
  );

  it('provides a complete escaped registration-resume template in both supported locales', () => {
    for (const locale of ['de', 'en'] satisfies ReadonlyArray<'de' | 'en'>) {
      const rendered = renderMailTemplate(
        defaultMailTemplate('registration-resume', locale),
        'registration-resume',
        {
          recipientName: '<Sam>',
          resumeUrl: 'https://example.test/registration/resume#token=opaque',
        },
      );
      expect(rendered.subject).toBeTruthy();
      expect(rendered.html).toContain('&lt;Sam&gt;');
      expect(rendered.html).toContain('registration/resume#token=opaque');
    }
  });
  it('provides a co-driver link template in both locales and escapes the names', () => {
    for (const locale of ['de', 'en'] satisfies ReadonlyArray<'de' | 'en'>) {
      const rendered = renderMailTemplate(
        defaultMailTemplate('passenger-link', locale),
        'passenger-link',
        {
          recipientName: '<Max>',
          driverName: 'Tom P.',
          eventName: 'Bergpreis',
          linkUrl: 'https://example.test/passenger?token=opaque',
        },
      );
      expect(rendered.subject).toContain('Bergpreis');
      expect(rendered.html).toContain('&lt;Max&gt;');
      expect(rendered.html).toContain('passenger?token=opaque');
      expect(rendered.text).toContain('Tom P.');
    }
  });
  it('binds co-driver links to the origin of the job organization', async () => {
    const tenantId = '11111111-1111-4111-8111-111111111111';
    const run = async (linkUrl: string) => {
      const h = setup(tenantId, {
        templateKey: 'passenger-link',
        variables: {
          recipientName: 'Max',
          driverName: 'Tom P.',
          eventName: 'Bergpreis',
          linkUrl,
        },
      });
      await createMailOutboxTask({
        deploymentMode: 'cloud',
        getOrganization: async () => ({ status: 'active' }),
        repository: h.repo,
        mail: h.mail,
        canonicalOrigin: async () => 'https://example.test',
      })(
        {
          type: 'mail.outbox',
          schemaVersion: 1,
          organizationId: tenantId,
          correlationId: 'c',
          payload: { outboxId: 'mail-1' },
        },
        { job: { id: 'j' } },
      );
      return h;
    };
    const sent = await run('https://example.test/passenger?token=abc');
    expect(sent.mail.send).toHaveBeenCalledOnce();
    await expect(
      run('https://evil.example.test/passenger?token=abc'),
    ).rejects.toThrow(/canonical origin/);
  });
  it.each(['de', 'en'] as const)(
    'renders the payment confirmation and the entry confirmation with the pay-later link in %s',
    (locale) => {
      const payment = renderMailTemplate(
        defaultMailTemplate('payment-received', locale),
        'payment-received',
        {
          recipientName: 'Max',
          eventName: 'Bergpreis',
          amount: '42,00 €',
          paymentReference: 'RF18 1234',
          portalUrl: 'https://example.test/events/bergpreis/my-entry',
        },
      );
      expect(payment.text).toContain('42,00 €');
      expect(payment.text).toContain('RF18 1234');
      expect(payment.html).toContain(
        'href="https://example.test/events/bergpreis/my-entry"',
      );
      const confirmation = renderMailTemplate(
        defaultMailTemplate('entry-received', locale),
        'entry-received',
        {
          recipientName: 'Max',
          eventName: 'Bergpreis',
          paymentSummary: 'Offener Betrag: 42,00 €',
          portalUrl: 'https://example.test/events/bergpreis/my-entry',
        },
      );
      expect(confirmation.text).toContain('Offener Betrag: 42,00 €');
      // The link signs the participant in directly: no "request a link" wording.
      for (const text of [confirmation.text, payment.text]) {
        expect(text).toMatch(/Direkt zu deiner Nennung|straight to your entry/);
        expect(text).not.toMatch(/Zugangslink|access link|anfordern|request/i);
      }
      for (const html of [confirmation.html, payment.html])
        expect(html).toMatch(/Direkt zu deiner Nennung|straight to your entry/);
      expect(confirmation.text).toContain(
        'https://example.test/events/bergpreis/my-entry',
      );
    },
  );

  it('resolves the relative portal link of payment mails against the canonical origin of the organization', async () => {
    const tenantId = '11111111-1111-4111-8111-111111111111';
    const h = setup(tenantId, {
      templateKey: 'payment-received',
      variables: {
        recipientName: 'Max',
        eventName: 'Bergpreis',
        amount: '42,00 €',
        paymentReference: 'RF18 1234',
        portalUrl: '/events/bergpreis/my-entry',
      },
    });
    await createMailOutboxTask({
      deploymentMode: 'cloud',
      getOrganization: async () => ({ status: 'active' }),
      repository: h.repo,
      mail: h.mail,
      canonicalOrigin: async () => 'https://example.test',
    })(
      {
        type: 'mail.outbox',
        schemaVersion: 1,
        organizationId: tenantId,
        correlationId: 'c',
        payload: { outboxId: 'mail-1' },
      },
      { job: { id: 'j' } },
    );
    expect(h.mail.send).toHaveBeenCalledWith(
      expect.objectContaining({
        text: expect.stringContaining(
          'https://example.test/events/bergpreis/my-entry',
        ),
      }),
    );
  });

  it('renders the latest driver note placeholder in status-change mail', () => {
    const rendered = renderMailTemplate(
      defaultMailTemplate('status-change', 'de'),
      'status-change',
      {
        recipientName: 'Sam',
        eventName: 'Bergpreis',
        statusKey: 'accepted',
        statusLabelDe: 'Angenommen',
        statusLabelEn: 'Accepted',
        driverNote: 'Bitte Unterlagen mitbringen',
        portalUrl: 'https://example.test/events/bergpreis/my-entry',
      },
    );
    expect(rendered.text).toContain('Bitte Unterlagen mitbringen');
    expect(rendered.text).toContain(
      'https://example.test/events/bergpreis/my-entry',
    );
  });
  it('escapes HTML values and rejects unknown placeholders', () => {
    expect(
      renderMailTemplate(
        {
          subject: '{{recipientName}}',
          text: '{{recipientName}}',
          html: '{{recipientName}}',
        },
        'verification',
        { recipientName: '<x>', verificationUrl: 'url' },
      ).html,
    ).toContain('&lt;x&gt;');
    expect(() =>
      renderMailTemplate(
        { subject: '{{foreign}}', text: '', html: '' },
        'verification',
        { recipientName: 'x', verificationUrl: 'u' },
      ),
    ).toThrow('Unknown');
  });
  it('retries with exponential backoff and marks final failure', async () => {
    const h = setup();
    h.mail.send = vi.fn().mockRejectedValue(new Error('smtp unavailable'));
    await processMailOutboxJob({
      ctx,
      outboxId: 'mail-1',
      deps: { ...h, now: () => new Date(0), maxAttempts: 2 },
    });
    await processMailOutboxJob({
      ctx,
      outboxId: 'mail-1',
      deps: { ...h, now: () => new Date(30_000), maxAttempts: 2 },
    });
    expect(h.state().status).toBe('failed');
    expect(h.state().deliveries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          outcome: 'retry',
          availableAt: new Date(30_000),
        }),
        expect.objectContaining({ outcome: 'failed' }),
      ]),
    );
  });
  it('a duplicate execution does not send again after delivery', async () => {
    const h = setup();
    await processMailOutboxJob({ ctx, outboxId: 'mail-1', deps: h });
    await processMailOutboxJob({ ctx, outboxId: 'mail-1', deps: h });
    expect(h.mail.send).toHaveBeenCalledTimes(1);
  });
  it('ends malformed and foreign community envelopes without Graphile retries', async () => {
    const organizationA = '11111111-1111-4111-8111-111111111111';
    const organizationB = '22222222-2222-4222-8222-222222222222';
    const h = setup();
    const task = createMailOutboxTask({
      deploymentMode: 'community',
      communityOrganizationId: organizationA,
      getOrganization: async () => ({ status: 'active' }),
      repository: h.repo,
      mail: h.mail,
      canonicalOrigin: staticCanonicalOrigin('https://race.example.test'),
    });
    await expect(
      task(
        {
          type: 'mail.outbox',
          schemaVersion: 1,
          correlationId: 'c',
          payload: { outboxId: 'mail-1' },
        },
        { job: { id: 'j' } },
      ),
    ).resolves.toBeUndefined();
    await expect(
      task(
        {
          type: 'mail.outbox',
          schemaVersion: 1,
          organizationId: organizationB,
          correlationId: 'c',
          payload: { outboxId: 'mail-1' },
        },
        { job: { id: 'j' } },
      ),
    ).resolves.toBeUndefined();
    expect(h.mail.send).not.toHaveBeenCalled();
    expect(h.state()).toMatchObject({
      status: 'pending',
      attempts: 0,
      claims: 0,
    });
  });
  it('binds verification links to the origin of the job organization', async () => {
    const tenantId = '11111111-1111-4111-8111-111111111111';
    const run = async (origin: string | null) => {
      const h = setup(tenantId);
      const task = createMailOutboxTask({
        deploymentMode: 'cloud',
        getOrganization: async () => ({ status: 'active' }),
        repository: h.repo,
        mail: h.mail,
        canonicalOrigin: async (tenant) =>
          tenant.organizationId === tenantId
            ? origin
            : 'https://other.example.test',
      });
      await task(
        {
          type: 'mail.outbox',
          schemaVersion: 1,
          organizationId: tenantId,
          correlationId: 'c',
          payload: { outboxId: 'mail-1' },
        },
        { job: { id: 'j' } },
      );
      return h;
    };
    const sent = await run('https://example.test');
    expect(sent.mail.send).toHaveBeenCalledOnce();
    const foreign = run('https://other.example.test');
    await expect(foreign).rejects.toThrow(/canonical origin/);
    await expect(run(null)).rejects.toThrow(/unavailable/);
  });
  it('ends missing and foreign tenant jobs without sending or mutating state', async () => {
    const h = setup();
    const task = (repository: MailOutboxRepository) =>
      createMailOutboxTask({
        deploymentMode: 'cloud',
        getOrganization: async () => ({ status: 'active' }),
        repository,
        mail: h.mail,
        canonicalOrigin: staticCanonicalOrigin('https://race.example.test'),
      });
    await task({ ...h.repo, get: async () => null })(
      {
        type: 'mail.outbox',
        schemaVersion: 1,
        organizationId: '11111111-1111-4111-8111-111111111111',
        correlationId: 'c',
        payload: { outboxId: 'missing' },
      },
      { job: { id: 'job' } },
    );
    await task({
      ...h.repo,
      get: async () => ({
        ...(await h.repo.get(ctx, 'mail-1'))!,
        organizationId: 'org-b',
      }),
    })(
      {
        type: 'mail.outbox',
        schemaVersion: 1,
        organizationId: '11111111-1111-4111-8111-111111111111',
        correlationId: 'c',
        payload: { outboxId: 'mail-1' },
      },
      { job: { id: 'job' } },
    );
    expect(h.mail.send).not.toHaveBeenCalled();
    expect(h.state()).toMatchObject({
      status: 'pending',
      attempts: 0,
      claims: 0,
      deliveries: [],
    });
  });
});

describe('message campaign delivery', () => {
  it('renders campaign content and forwards uploaded PDFs to the mail adapter', async () => {
    const row: MailOutboxRecord = {
      id: 'message-1',
      organizationId: 'org-a',
      eventId: 'event-1',
      templateKey: 'message-campaign',
      templateVersion: 1,
      locale: 'en',
      recipient: 'driver@example.test',
      idempotencyKey: 'campaign-entry',
      variables: { subject: 'Hello Ada', body: 'Welcome to Spring Run' },
      status: 'pending',
      attempts: 0,
      attachments: [
        {
          filename: 'rules.pdf',
          contentType: 'application/pdf',
          content: new Uint8Array([37, 80, 68, 70, 45]),
        },
      ],
    };
    let finished = false;
    const repository: MailOutboxRepository = {
      get: async () => row,
      claim: async () => ({ ...row, status: 'sending' }),
      template: async () => null,
      organizationMailConfig: async () => ({
        from: 'club@example.test',
        replyTo: null,
      }),
      finish: async (_context, _id, result) => {
        finished = result.outcome === 'sent';
      },
    };
    const sent: Array<
      Parameters<
        NonNullable<
          Parameters<typeof processMailOutboxJob>[0]['deps']['mail']['send']
        >
      >[0]
    > = [];
    await processMailOutboxJob({
      ctx,
      outboxId: row.id,
      deps: {
        repository,
        mail: {
          send: async (message) => {
            sent.push(message);
          },
        },
      },
    });
    expect(finished).toBe(true);
    expect(sent[0]).toMatchObject({
      subject: 'Hello Ada',
      text: 'Welcome to Spring Run',
      to: row.recipient,
    });
    expect(sent[0]?.attachments?.[0]).toMatchObject({
      filename: 'rules.pdf',
      contentType: 'application/pdf',
    });
  });
});

describe('campaign attachment storage delivery', () => {
  it('loads tenant-owned PDFs from object storage before SMTP delivery', async () => {
    const tenantId = '11111111-1111-4111-8111-111111111111';
    const objectId = '22222222-2222-4222-8222-222222222222';
    const row: MailOutboxRecord = {
      id: 'mail-attachment',
      organizationId: tenantId,
      eventId: 'event-id',
      templateKey: 'message-campaign',
      templateVersion: 1,
      locale: 'en',
      recipient: 'driver@example.test',
      idempotencyKey: 'mail-attachment-key',
      variables: {
        subject: 'Hello',
        body: 'See attached',
      },
      status: 'pending',
      attempts: 0,
      attachmentRefs: [{ objectId, filename: 'rules.pdf' }],
    };
    const repository: MailOutboxRepository = {
      get: async () => row,
      claim: async () => ({ ...row, status: 'sending' }),
      template: async () => null,
      organizationMailConfig: async () => ({
        from: 'club@example.test',
        replyTo: null,
      }),
      finish: async () => {},
    };
    const storage: ObjectStorageProvider = {
      put: async () => {
        throw new Error('not used');
      },
      head: async (requestedTenant, requestedObject) =>
        requestedTenant === organizationId(tenantId) &&
        requestedObject === objectId
          ? {
              organizationId: organizationId(tenantId),
              objectId,
              contentType: 'application/pdf',
              size: 5,
              sha256: 'a'.repeat(64),
            }
          : null,
      get: async (requestedTenant, requestedObject) =>
        requestedTenant === organizationId(tenantId) &&
        requestedObject === objectId
          ? {
              ref: {
                organizationId: organizationId(tenantId),
                objectId,
                contentType: 'application/pdf',
                size: 5,
                sha256: 'a'.repeat(64),
              },
              body: new Uint8Array([37, 80, 68, 70, 45]),
            }
          : null,
      delete: async () => {},
    };
    const received: MailAttachment[][] = [];
    const task = createMailOutboxTask({
      deploymentMode: 'cloud',
      getOrganization: async () => ({ status: 'active' }),
      repository,
      mail: {
        send: async (message) => {
          received.push([...(message.attachments ?? [])]);
        },
      },
      canonicalOrigin: staticCanonicalOrigin('https://example.test'),
      storage,
    });
    await task(
      {
        type: 'mail.outbox',
        schemaVersion: 1,
        organizationId: tenantId,
        correlationId: 'corr',
        payload: { outboxId: row.id },
      },
      { job: { id: 'worker-job' } },
    );
    expect(received[0]).toEqual([
      {
        filename: 'rules.pdf',
        contentType: 'application/pdf',
        content: new Uint8Array([37, 80, 68, 70, 45]),
      },
    ]);
  });
});

describe('mail layout branding boundary', () => {
  it('uses club identity for invitations too, but keeps contact details out of invitation previews', async () => {
    for (const key of ['verification', 'team-invitation'] as const) {
      const h = setup('org-a', {
        templateKey: key,
        variables:
          key === 'verification'
            ? {
                recipientName: 'Ada',
                verificationUrl: 'https://club.example.test/verify',
              }
            : {
                role: 'office',
                linkUrl: 'https://club.example.test/invitation',
              },
      });
      const branding = vi.fn(async () => ({
        name: '<Club>',
        color: '#123456',
        contactEmail: 'office@club.example.test',
      }));
      h.repository.branding = branding;
      await processMailOutboxJob({ ctx, outboxId: 'mail-1', deps: h });
      const mail = (
        h.mail.send.mock.calls as unknown as Array<[{ html: string }]>
      )[0]![0] as {
        html: string;
      };
      expect(mail.html).toContain('data-mail-layout');
      if (key === 'verification') {
        expect(mail.html).toContain('&lt;Club&gt;');
        expect(branding).toHaveBeenCalledOnce();
      } else {
        expect(mail.html).toContain('&lt;Club&gt;');
        expect(mail.html).not.toContain('office@club.example.test');
        expect(branding).toHaveBeenCalledOnce();
      }
    }
  });
  it('resolves a tenant-owned raster logo to an inline attachment without external image URLs', async () => {
    const tenant = '11111111-1111-4111-8111-111111111111';
    const h = setup(tenant);
    h.repository.branding = async () => ({
      name: 'Club',
      logoObjectId: 'logo-id',
    });
    const get = vi.fn(async () => ({
      ref: {
        organizationId: ctx.organizationId,
        objectId: 'logo-id',
        contentType: 'image/png',
        size: 3,
        sha256: 'a'.repeat(64),
      },
      body: new Uint8Array([1, 2, 3]),
    }));
    const storage: ObjectStorageProvider = {
      get,
      put: async () => {
        throw new Error('unused');
      },
      head: async () => null,
      delete: async () => {},
    };
    await createMailOutboxTask({
      deploymentMode: 'cloud',
      getOrganization: async () => ({ status: 'active' }),
      repository: h.repository,
      mail: h.mail,
      storage,
      canonicalOrigin: staticCanonicalOrigin('https://example.test'),
    })(
      {
        type: 'mail.outbox',
        schemaVersion: 1,
        organizationId: tenant,
        correlationId: 'corr',
        payload: { outboxId: 'mail-1' },
      },
      { job: { id: 'job' } },
    );
    expect(get).toHaveBeenCalledWith(tenant, 'logo-id');
    expect(h.mail.send).toHaveBeenCalledWith(
      expect.objectContaining({
        html: expect.stringContaining('src="cid:club-logo@nennbox"'),
        attachments: [
          expect.objectContaining({
            contentId: 'club-logo@nennbox',
            contentType: 'image/png',
          }),
        ],
      }),
    );
  });
});

it('delivers essential participant copy when the optional club logo cannot be read', async () => {
  const tenant = '11111111-1111-4111-8111-111111111111';
  const h = setup(tenant);
  h.repository.branding = async () => ({
    name: 'Club',
    logoObjectId: 'missing-logo',
  });
  const storage: ObjectStorageProvider = {
    get: async () => {
      throw new Error('Storage checksum failure');
    },
    put: async () => {
      throw new Error('unused');
    },
    head: async () => null,
    delete: async () => {},
  };
  await createMailOutboxTask({
    deploymentMode: 'cloud',
    getOrganization: async () => ({ status: 'active' }),
    repository: h.repository,
    mail: h.mail,
    storage,
    canonicalOrigin: staticCanonicalOrigin('https://example.test'),
  })(
    {
      type: 'mail.outbox',
      schemaVersion: 1,
      organizationId: tenant,
      correlationId: 'corr',
      payload: { outboxId: 'mail-1' },
    },
    { job: { id: 'job' } },
  );
  expect(h.mail.send).toHaveBeenCalledWith(
    expect.objectContaining({
      html: expect.stringContaining('Club'),
      text: expect.stringContaining('https://example.test/verify'),
    }),
  );
  expect(h.state().status).toBe('sent');
});
