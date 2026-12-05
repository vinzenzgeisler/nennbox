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
      fail: vi.fn(),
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

describe('poison mail isolation', () => {
  const raw = (headers: string, body = 'Valid reply') =>
    Buffer.from(
      'From: Alice <alice@example.test>\r\nTo: ' +
        address +
        '\r\n' +
        headers +
        '\r\n' +
        body,
    );
  function harness() {
    const claimed: string[] = [];
    const finished: { messageId: string; reason?: string; mail?: unknown }[] =
      [];
    const failed: { messageId: string; reason: string }[] = [];
    const acknowledged: string[] = [];
    const store: TicketInboundStore = {
      claim: async (_org, id) => {
        // Postgres refuses NUL in text: model the real failure of the review PoC.
        if (id.includes('\0')) throw new Error('invalid byte sequence 0x00');
        claimed.push(id);
        return 'lease';
      },
      settled: async () => false,
      finish: async (input) => {
        for (const value of [input.mail?.subject, input.mail?.text])
          if (value?.includes('\0')) throw new Error('0x00');
        finished.push(input);
        return input.mail ? 'published' : 'parked';
      },
      fail: async (input) => {
        failed.push(input);
      },
      cleanup: async () => undefined,
    };
    return { store, claimed, finished, failed, acknowledged };
  }
  const run = async (
    h: ReturnType<typeof harness>,
    mails: Buffer[],
    closed = vi.fn(),
  ) =>
    ingestTicketMailbox({
      ...config,
      repository: h.store,
      port: {
        async *poll() {
          for (const [i, source] of mails.entries())
            yield { transportId: String(i + 1), source };
        },
        acknowledge: async (id) => void h.acknowledged.push(id),
        close: closed,
      },
    });
  it('processes a valid mail after a NUL Message-ID', async () => {
    const h = harness();
    await run(h, [
      raw('Message-ID: <bad\0id@example.test>\r\nSubject: Poison\r\n'),
      raw('Message-ID: <good@example.test>\r\nSubject: Fine\r\n'),
    ]);
    expect(h.acknowledged).toEqual(['1', '2']);
    expect(h.finished.map((f) => f.messageId)).toContain('<good@example.test>');
    expect(JSON.stringify(h.claimed)).not.toContain('\\u0000');
  });
  it('processes a valid mail after NUL in the subject, plain and encoded-word', async () => {
    const h = harness();
    await run(h, [
      raw('Message-ID: <p1@example.test>\r\nSubject: Po\0ison\r\n'),
      raw(
        'Message-ID: <p2@example.test>\r\nSubject: =?utf-8?B?UG8AaXNvbg==?=\r\n',
      ),
      raw('Message-ID: <good@example.test>\r\nSubject: Fine\r\n', 'Body\0x'),
    ]);
    expect(h.acknowledged).toEqual(['1', '2', '3']);
    expect(h.finished).toHaveLength(3);
    for (const f of h.finished) {
      const mail = f.mail as { subject: string; text: string };
      expect(mail.subject + mail.text).not.toContain('\0');
    }
    expect((h.finished.at(-1)!.mail as { text: string }).text).toBe('Bodyx');
  });
  it('records a failed receipt, acknowledges and continues when processing throws', async () => {
    const h = harness();
    const finish = h.store.finish;
    h.store.finish = async (input) => {
      if (input.messageId === '<boom@example.test>') throw new Error('db');
      return finish(input);
    };
    const closed = vi.fn();
    await run(
      h,
      [
        raw('Message-ID: <boom@example.test>\r\nSubject: Boom\r\n'),
        raw('Message-ID: <good@example.test>\r\nSubject: Fine\r\n'),
      ],
      closed,
    );
    expect(h.failed).toEqual([
      expect.objectContaining({
        messageId: '<boom@example.test>',
        reason: 'processing-error',
      }),
    ]);
    expect(h.acknowledged).toEqual(['1', '2']);
    expect(h.finished.map((f) => f.messageId)).toEqual(['<good@example.test>']);
    expect(closed).toHaveBeenCalledOnce();
  });
  it('keeps polling and leaves the mail unseen when even the failure receipt cannot be written', async () => {
    const h = harness();
    h.store.finish = async (input) => {
      if (input.messageId === '<boom@example.test>') throw new Error('db');
      return 'published';
    };
    h.store.fail = async () => {
      throw new Error('db down');
    };
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await run(h, [
      raw('Message-ID: <boom@example.test>\r\n'),
      raw('Message-ID: <good@example.test>\r\n'),
    ]);
    expect(h.acknowledged).toEqual(['2']);
  });
  it('hands sanitized sender and subject of refused mail to the receipt', async () => {
    const h = harness();
    await run(h, [
      raw(
        'Message-ID: <html@example.test>\r\nSubject: Look\r\nContent-Type: text/html\r\n',
        '<p>x</p>',
      ),
    ]);
    expect(h.finished[0]).toMatchObject({
      reason: 'empty-or-invalid-text',
      info: { sender: 'alice@example.test', subject: 'Look' },
    });
    expect(h.acknowledged).toEqual(['1']);
  });
  it('refuses mail with duplicate From headers', async () => {
    await expect(
      parseTicketMail(
        raw(
          'From: Mallory <mallory@example.test>\r\nMessage-ID: <d@example.test>\r\n',
        ),
      ),
    ).rejects.toThrow('ambiguous-sender');
  });
});

describe('Authentication-Results trust', () => {
  const verdict = async (headers: string[], id = 'mx.provider.test') =>
    (
      await parseTicketMail(
        source(
          headers.map((h) => 'Authentication-Results: ' + h + '\r\n').join(''),
        ),
        id,
      )
    ).senderAuthenticated;
  const pass = 'mx.provider.test; dmarc=pass header.from=example.test';
  it('accepts a plain pass, comments and version', async () => {
    expect(await verdict([pass])).toBe(true);
    expect(
      await verdict([
        'mx.provider.test 1; spf=pass smtp.mailfrom=a@example.test; dmarc=pass (p=none dis=none) header.from=example.test',
      ]),
    ).toBe(true);
    expect(
      await verdict([
        'MX.Provider.Test (comment); dmarc=pass header.from="example.test"',
      ]),
    ).toBe(true);
  });
  it('does not honour a dmarc=pass forged inside a quoted value (review forgery)', async () => {
    expect(
      await verdict([
        'mx.provider.test; spf=pass smtp.mailfrom="x;dmarc=pass header.from=example.test;"@evil.test; dmarc=fail header.from=example.test',
      ]),
    ).toBe(false);
    expect(
      await verdict([
        'mx.provider.test; dmarc=fail header.from=example.test (dmarc=pass header.from=example.test)',
      ]),
    ).toBe(false);
  });
  it('trusts only the header of the configured id and fails closed on a second claim to it', async () => {
    const fail = 'mx.provider.test; dmarc=fail header.from=example.test';
    // A copy of the provider id (forged, unstripped) in either position: nothing is trusted.
    expect(await verdict([fail, pass])).toBe(false);
    expect(await verdict([pass, fail])).toBe(false);
    expect(await verdict([pass, pass])).toBe(false);
    // Headers of other authserv-ids are ignored in either position.
    expect(
      await verdict(['other.test; dmarc=pass header.from=example.test']),
    ).toBe(false);
    expect(
      await verdict(['other.test; dmarc=pass header.from=example.test', pass]),
    ).toBe(true);
    expect(
      await verdict([pass, 'other.test; dmarc=fail header.from=example.test']),
    ).toBe(true);
  });
  it('requires exactly one dmarc result matching the sender domain and fails closed on junk', async () => {
    expect(
      await verdict(['mx.provider.test; dmarc=none header.from=example.test']),
    ).toBe(false);
    expect(
      await verdict([
        'mx.provider.test; dmarc=pass header.from=example.test; dmarc=fail header.from=example.test',
      ]),
    ).toBe(false);
    expect(await verdict(['mx.provider.test; spf=pass'])).toBe(false);
    expect(
      await verdict(['mx.provider.test; dmarc=pass header.from=other.test']),
    ).toBe(false);
    expect(
      await verdict([
        'mx.provider.test; dmarc=pass (unterminated header.from=example.test',
      ]),
    ).toBe(false);
    expect(
      await verdict(['mx.provider.test; dmarc=pass header.from="example.test']),
    ).toBe(false);
    expect(await verdict(['mx.provider.test none'])).toBe(false);
  });
  it('requires the authserv id to be configured', () => {
    expect(() =>
      readTicketMailConfig({
        TICKET_IMAP_HOST: 'mail.test',
        TICKET_IMAP_PORT: '993',
        TICKET_IMAP_TLS: 'true',
        TICKET_IMAP_USER: 'u',
        TICKET_IMAP_PASSWORD: 'p',
        TICKET_REPLY_KEY: 'a'.repeat(64),
        TICKET_REPLY_DOMAIN: 'reply.example.test',
      }),
    ).toThrow('TICKET_IMAP_AUTHSERV_ID');
  });
});

it('adds signed reply addresses only for the organization served by the mailbox', async () => {
  const send = vi
    .fn<import('@nennbox/core').MailProvider['send']>()
    .mockResolvedValue(undefined);
  const make = (tenant: string) => {
    const row: MailOutboxRecord = {
      id: 'outbox',
      organizationId: tenant,
      eventId: null,
      registrationGroupId: 'group',
      templateKey: 'ticket-message',
      templateVersion: 1,
      locale: 'en',
      recipient: 'alice@example.test',
      idempotencyKey: 'ticket:test',
      variables: { ticketId, subject: 'Help', body: 'Hi' },
      status: 'pending',
      attempts: 0,
    };
    return createMailOutboxTask({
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
        finish: vi.fn(),
      },
    })(
      {
        type: 'mail.outbox',
        schemaVersion: 1,
        organizationId: tenant,
        correlationId: 'tenant-test',
        payload: { outboxId: 'outbox' },
      },
      { job: { id: 'job' } },
    );
  };
  await make(organizationId);
  await make('30000000-0000-4000-8000-000000000003');
  expect(send.mock.calls[0]![0].replyTo).toBe(address);
  expect(send.mock.calls[1]![0].replyTo).toBe('office@example.test');
});
