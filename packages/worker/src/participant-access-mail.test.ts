import { describe, expect, it, vi } from 'vitest';
import {
  deriveParticipantAccessToken,
  deriveParticipantStepUpCode,
} from '@nennbox/adapter-postgres';
import {
  createMailOutboxTask,
  type MailOutboxRecord,
  type MailOutboxRepository,
} from './mail.js';

const tenantId = '11111111-1111-4111-8111-111111111111';
const key = 'c'.repeat(64);
const nonce = 'n'.repeat(43);

/** Runs one outbox row through the worker task and returns what SMTP would send. */
async function deliver(
  templateKey: MailOutboxRecord['templateKey'],
  variables: Record<string, string>,
  tokenKey: string | null = key,
) {
  const row: MailOutboxRecord = {
    id: 'mail-1',
    organizationId: tenantId,
    eventId: null,
    templateKey,
    templateVersion: 1,
    locale: 'de',
    recipient: 'person@example.test',
    idempotencyKey: 'key',
    variables,
    status: 'pending',
    attempts: 0,
  };
  const repository: MailOutboxRepository = {
    get: async () => row,
    claim: async () => ({ ...row, status: 'sending' }),
    template: async () => null,
    organizationMailConfig: async () => ({
      from: 'org@example.test',
      replyTo: null,
    }),
    finish: async () => {},
  };
  const mail = {
    send: vi.fn<(message: unknown) => Promise<void>>(async () => {}),
  };
  await createMailOutboxTask({
    ...(tokenKey ? { invitationTokenKey: tokenKey } : {}),
    deploymentMode: 'cloud',
    getOrganization: async () => ({ status: 'active' }),
    repository,
    mail,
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
  return mail.send.mock.calls[0]![0] as unknown as {
    text: string;
    html: string;
  };
}

/** Review finding P1-2 (PR #306): the outbox holds a nonce, the worker derives token and code. */
describe('participant access in the mail worker (#291)', () => {
  it('derives the personal link token from the outbox nonce and binds the link to the canonical origin', async () => {
    const token = deriveParticipantAccessToken(key, nonce);
    const sent = await deliver('driver-portal-link', {
      recipientName: 'Erika',
      eventName: 'Bergpreis',
      linkUrl: '/events/bergpreis/my-entry',
      accessNonce: nonce,
    });
    expect(sent.text).toContain(
      `https://example.test/events/bergpreis/my-entry#token=${token}`,
    );
    expect(sent.html).toContain(
      `href="https://example.test/events/bergpreis/my-entry#token=${token}"`,
    );
  });

  it('carries the personal link of notification mails the same way', async () => {
    const token = deriveParticipantAccessToken(key, nonce);
    const sent = await deliver('payment-received', {
      recipientName: 'Max',
      eventName: 'Bergpreis',
      amount: '42,00 €',
      paymentReference: 'RF18 1234',
      portalUrl: '/events/bergpreis/my-entry',
      accessNonce: nonce,
    });
    expect(sent.text).toContain(
      `https://example.test/events/bergpreis/my-entry#token=${token}`,
    );
  });

  it.each(['payment-reminder-1', 'payment-reminder-2'] as const)(
    'turns the relative portal link of %s into an absolute personal link (review P1-3)',
    async (templateKey) => {
      const token = deriveParticipantAccessToken(key, nonce);
      const sent = await deliver(templateKey, {
        recipientName: 'Max',
        eventName: 'Bergpreis',
        portalUrl: '/events/bergpreis/my-entry',
        accessNonce: nonce,
      });
      expect(sent.text).toContain(
        `https://example.test/events/bergpreis/my-entry#token=${token}`,
      );
      expect(sent.text).not.toMatch(/(^|\s)\/events\//);
    },
  );

  it('sends the plain portal link when the outbox row has no nonce', async () => {
    const sent = await deliver('payment-received', {
      recipientName: 'Max',
      eventName: 'Bergpreis',
      amount: '42,00 €',
      paymentReference: 'RF18 1234',
      portalUrl: '/events/bergpreis/my-entry',
    });
    expect(sent.text).toContain(
      'https://example.test/events/bergpreis/my-entry',
    );
    expect(sent.text).not.toContain('#token=');
  });

  it('derives the step-up code digits from the nonce', async () => {
    const sent = await deliver('driver-portal-stepup', {
      recipientName: 'Erika',
      eventName: 'Bergpreis',
      accessNonce: nonce,
    });
    const code = deriveParticipantStepUpCode(key, nonce);
    expect(code).toMatch(/^\d{6}$/);
    expect(sent.text).toContain(code);
  });

  it('sends the lock notice with the owner’s own link and the way out', async () => {
    const sent = await deliver('driver-portal-challenge-lock', {
      recipientName: 'Erika',
      eventName: 'Bergpreis',
      portalUrl: '/events/bergpreis/my-entry',
      accessNonce: nonce,
    });
    expect(sent.text).toContain('Überall abmelden');
    expect(sent.text).toContain(
      `https://example.test/events/bergpreis/my-entry#token=${deriveParticipantAccessToken(key, nonce)}`,
    );
  });

  it('refuses to send a nonce mail without the server key instead of mailing a dead link', async () => {
    await expect(
      deliver(
        'driver-portal-link',
        {
          recipientName: 'Erika',
          eventName: 'Bergpreis',
          linkUrl: '/events/bergpreis/my-entry',
          accessNonce: nonce,
        },
        null,
      ),
    ).rejects.toThrow(/not configured/);
  });
});
