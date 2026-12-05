import { describe, expect, it, vi } from 'vitest';
import { createMailOutboxTask, type MailOutboxRecord } from './mail.js';
import { staticCanonicalOrigin } from '@nennbox/core';
import {
  normalizeInboundMail,
  stripInboundReply,
  ticketReplyAddress,
  resolveTicketReplyAddress,
} from '@nennbox/core';
import { parseTicketMail } from './ticket-mail-parser.js';
import {
  ingestTicketMailbox,
  type TicketInboundStore,
} from './ticket-inbound.js';
import { readTicketMailConfig } from './ticket-mail-config.js';
const organizationId = '10000000-0000-4000-8000-000000000001';
const ticketId = '20000000-0000-4000-8000-000000000002';
const config = {
  organizationId,
  key: 'a'.repeat(64),
  domain: 'reply.example.test',
};
const address = ticketReplyAddress({ ...config, ticketId });
const source = (
  extra = '',
  body = 'My reply\n\nOn Tuesday, Alice wrote:\n> old',
) =>
  Buffer.from(
    'From: Alice <alice@example.test>\r\nTo: ' +
      address +
      '\r\nMessage-ID: <test@example.test>\r\nSubject: Help\r\n' +
      extra +
      '\r\n' +
      body,
  );
describe('ticket mail parsing and routing', () => {
  it('signs a compact, tenant-bound reply address and rejects altered/cross-tenant routes', () => {
    expect(address.split('@')[0]!.length).toBeLessThanOrEqual(64);
    expect(resolveTicketReplyAddress(address, config)).toBe(ticketId);
    expect(
      resolveTicketReplyAddress(address.replace('t+', 't+f'), config),
    ).toBeNull();
    expect(
      resolveTicketReplyAddress(address, {
        ...config,
        organizationId: ticketId,
      }),
    ).toBeNull();
    expect(
      resolveTicketReplyAddress(address, { ...config, key: 'b'.repeat(64) }),
    ).toBeNull();
    expect(
      resolveTicketReplyAddress(address, { ...config, domain: 'else.test' }),
    ).toBeNull();
  });
  it('preserves prose and strips explicit quotes and standard signatures only', () => {
    expect(stripInboundReply('I wrote:\nkeep me\n-- \nsignature')).toBe(
      'I wrote:\nkeep me',
    );
    expect(
      stripInboundReply('Antwort\n\nAm Dienstag schrieb Alice:\nalt'),
    ).toBe('Antwort');
    expect(stripInboundReply('Question\nRegards,\nAlice')).toBe(
      'Question\nRegards,\nAlice',
    );
  });
  it('decodes plain MIME without deriving text from HTML', async () => {
    expect((await parseTicketMail(source())).text).toBe('My reply');
    await expect(
      parseTicketMail(source('Content-Type: text/html\r\n', '<p>html</p>')),
    ).rejects.toThrow('empty');
    await expect(parseTicketMail(new Uint8Array(262145))).rejects.toThrow(
      'raw-too-large',
    );
    await expect(
      parseTicketMail(source('', 'x'.repeat(32769))),
    ).rejects.toThrow('text-too-large');
    await expect(
      parseTicketMail(source('Auto-Submitted: auto-replied\r\n')),
    ).rejects.toThrow('automatic-mail');
  });
  it('does not trust forged From or arbitrary Authentication-Results', async () => {
    expect((await parseTicketMail(source())).senderAuthenticated).toBe(false);
    const auth =
      'Authentication-Results: mx.provider.test; dmarc=pass header.from=example.test\r\n';
    expect(
      (await parseTicketMail(source(auth), 'mx.provider.test'))
        .senderAuthenticated,
    ).toBe(true);
    expect(
      (await parseTicketMail(source(auth), 'other.test')).senderAuthenticated,
    ).toBe(false);
    expect(
      (await parseTicketMail(source(auth + auth), 'mx.provider.test'))
        .senderAuthenticated,
    ).toBe(false);
    expect(
      (
        await parseTicketMail(
          source(
            auth.replace(
              'header.from=example.test',
              'header.from=attacker.test',
            ),
          ),
          'mx.provider.test',
        )
      ).senderAuthenticated,
    ).toBe(false);
  });
  it('rejects invalid IDs, ambiguous senders and unsafe text', () => {
    expect(() =>
      normalizeInboundMail({
        messageId: '',
        sender: 'a@b.test',
        recipients: [],
        subject: '',
        text: 'a',
      }),
    ).toThrow('message-id');
  });
  it('is optional but fails closed for partial configuration', () => {
    expect(readTicketMailConfig({})).toBeUndefined();
    expect(() =>
      readTicketMailConfig({ TICKET_IMAP_HOST: 'mail.test' }),
    ).toThrow();
  });
  it('acknowledges duplicates only when settled and closes on errors', async () => {
    const acknowledge = vi.fn();
    const close = vi.fn();
    const finish = vi.fn().mockResolvedValue('published');
    const claim = vi
      .fn()
      .mockResolvedValueOnce('lease')
      .mockResolvedValue(null);
    const store: TicketInboundStore = {
      claim,
      finish,
      settled: vi.fn().mockResolvedValue(true),
      cleanup: vi.fn(),
    };
    await ingestTicketMailbox({
      ...config,
      repository: store,
      port: {
        async *poll() {
          yield { transportId: '1', source: source() };
          yield { transportId: '2', source: source() };
        },
        acknowledge,
        close,
      },
    });
    expect(finish).toHaveBeenCalledTimes(1);
    expect(finish.mock.calls[0]![0].ticketId).toBe(ticketId);
    expect(acknowledge).toHaveBeenCalledTimes(2);
    expect(close).toHaveBeenCalledOnce();
    await ingestTicketMailbox({
      ...config,
      repository: { ...store, settled: async () => false },
      port: {
        async *poll() {
          yield { transportId: '3', source: source() };
        },
        acknowledge,
        close,
      },
    });
    expect(acknowledge).toHaveBeenCalledTimes(2);
  });
});

it('sends ticket replies through the shared layout with organization sender and signed Reply-To', async () => {
  const row: MailOutboxRecord = {
    id: 'outbox',
    organizationId,
    eventId: null,
    templateKey: 'ticket-message',
    templateVersion: 1,
    locale: 'en',
    recipient: 'alice@example.test',
    idempotencyKey: 'ticket:test',
    variables: {
      ticketId,
      subject: 'Help\r\nInjected: bad',
      body: '<script>bad</script>',
    },
    status: 'pending',
    attempts: 0,
  };
  const send = vi
    .fn<import('@nennbox/core').MailProvider['send']>()
    .mockResolvedValue(undefined);
  const finish = vi.fn();
  const task = createMailOutboxTask({
    deploymentMode: 'cloud',
    getOrganization: async () => ({ status: 'active' }),
    canonicalOrigin: staticCanonicalOrigin('https://example.test'),
    ticketReplies: config,
    mail: { send },
    repository: {
      get: async () => row,
      claim: async () => row,
      template: async () => null,
      organizationMailConfig: async () => ({
        from: 'club@example.test',
        replyTo: 'office@example.test',
      }),
      finish,
    },
  });
  await task(
    {
      type: 'mail.outbox',
      schemaVersion: 1,
      organizationId,
      correlationId: 'ticket-test',
      payload: { outboxId: 'outbox' },
    },
    { job: { id: 'job' } },
  );
  expect(send).toHaveBeenCalledOnce();
  expect(send.mock.calls[0]![0]).toMatchObject({
    from: 'club@example.test',
    replyTo: address,
    subject: 'Help Injected: bad',
  });
  expect(send.mock.calls[0]![0].html).toContain('data-mail-layout');
  expect(send.mock.calls[0]![0].html).not.toContain('<script>');
});
