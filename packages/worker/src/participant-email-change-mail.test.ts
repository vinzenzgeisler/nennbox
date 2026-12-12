import { describe, expect, it, vi } from 'vitest';
import {
  deriveParticipantEmailChangeCode,
  deriveParticipantStepUpCode,
} from '@nennbox/adapter-postgres';
import {
  createMailOutboxTask,
  type MailOutboxRecord,
  type MailOutboxRepository,
} from './mail.js';
const key = 'c'.repeat(64),
  nonce = 'n'.repeat(43);
describe('participant email-change worker templates', () => {
  it('derives purpose-separated code from nonce at send time in both locales', async () => {
    const code = deriveParticipantEmailChangeCode(key, nonce);
    expect(code).toMatch(/^\d{6}$/);
    expect(code).not.toBe(deriveParticipantStepUpCode(key, nonce));
    for (const locale of ['de', 'en'] as const) {
      const row: MailOutboxRecord = {
        id: 'mail-1',
        organizationId: '11111111-1111-4111-8111-111111111111',
        eventId: null,
        templateKey: 'driver-portal-email-change',
        templateVersion: 1,
        locale,
        recipient: 'new@example.test',
        idempotencyKey: 'email-change:1',
        variables: {
          recipientName: 'Erika',
          eventName: 'Event',
          accessNonce: nonce,
        },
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
      const send = vi.fn<(message: unknown) => Promise<void>>(async () => {});
      await createMailOutboxTask({
        invitationTokenKey: key,
        deploymentMode: 'cloud',
        getOrganization: async () => ({ status: 'active' }),
        repository,
        mail: { send },
        canonicalOrigin: async () => 'https://example.test',
      })(
        {
          type: 'mail.outbox',
          schemaVersion: 1,
          organizationId: row.organizationId,
          correlationId: 'c',
          payload: { outboxId: row.id },
        },
        { job: { id: 'j' } },
      );
      const sent = send.mock.calls[0]![0] as { text: string; html: string };
      expect(sent.text).toContain(code);
      expect(sent.html).toContain(code);
      expect(sent.text).not.toContain(nonce);
    }
  });
});
