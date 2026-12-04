import { describe, expect, it, vi } from 'vitest';
import { organizationId } from '@nennbox/core';
import {
  defaultMailTemplate,
  processMailOutboxJob,
  renderMailTemplate,
  type MailOutboxRepository,
  type MailOutboxRecord,
} from './mail.js';
const ctx = {
  deploymentMode: 'cloud' as const,
  organizationId: organizationId('tenant-a'),
  jobId: 'test',
  correlationId: 'test',
};
describe('configurable status mail delivery', () => {
  it('renders new default events with safe escaped variables and preserves bulk line breaks', () => {
    for (const key of [
      'refund',
      'document-rejected',
      'waitlist-promoted',
    ] as const) {
      const rendered = renderMailTemplate(defaultMailTemplate(key, 'de'), key, {
        recipientName: '<Sam>',
        portalUrl: 'https://example.test/entry',
        reason: '<danger>',
        amount: '20 €',
      });
      expect(rendered.html).toContain('&lt;Sam&gt;');
      expect(rendered.html).not.toContain('<danger>');
      expect(rendered.text).toContain('https://example.test/entry');
    }
    const bulk = renderMailTemplate(
      defaultMailTemplate('message-campaign', 'de'),
      'message-campaign',
      { subject: 'Hallo', body: 'Absatz 1\n\n<script>Absatz 2' },
    );
    expect(bulk.html).toContain('Absatz 1<br><br>&lt;script&gt;Absatz 2');
  });
  it('uses custom subject/text and suppresses disabled queued notifications', async () => {
    const row: MailOutboxRecord = {
      id: 'mail',
      organizationId: ctx.organizationId,
      eventId: null,
      templateKey: 'accepted',
      templateVersion: 1,
      locale: 'de',
      recipient: 'sam@example.test',
      idempotencyKey: 'once',
      variables: { recipientName: '<Sam>' },
      status: 'pending',
      attempts: 0,
    };
    for (const enabled of [true, false]) {
      const finish = vi.fn(async () => {});
      const repository: MailOutboxRepository = {
        get: async () => row,
        claim: async () => row,
        organizationMailConfig: async () => ({
          from: 'sender@example.test',
          replyTo: null,
        }),
        template: async () => ({
          enabled,
          subject: 'Sondertext {{recipientName}}',
          text: 'Hallo {{recipientName}}',
          html: '<p>Hallo {{recipientName}}</p>',
        }),
        finish,
      };
      const mail = { send: vi.fn(async () => {}) };
      await processMailOutboxJob({
        ctx,
        outboxId: row.id,
        deps: { repository, mail },
      });
      expect(mail.send).toHaveBeenCalledTimes(enabled ? 1 : 0);
      if (enabled)
        expect(mail.send).toHaveBeenCalledWith(
          expect.objectContaining({
            subject: 'Sondertext <Sam>',
            html: expect.stringContaining('Hallo &lt;Sam&gt;'),
          }),
        );
      expect(finish).toHaveBeenCalledWith(ctx, row.id, {
        outcome: 'sent',
        attempts: 1,
      });
    }
  });
});
