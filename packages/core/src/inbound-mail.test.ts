import { describe, expect, it } from 'vitest';
import {
  InboundMailRejection,
  normalizeInboundMail,
  sanitizeInboundHeader,
  sanitizeInboundText,
  stripInboundReply,
} from './index.js';

const base = {
  messageId: '<a@example.test>',
  sender: 'Alice@Example.test',
  recipients: ['t+x@reply.example.test'],
  subject: 'Hilfe',
  text: 'Hallo',
};

describe('inbound mail normalization', () => {
  it('strips NUL and C0 controls from text but keeps tab and newline', () => {
    expect(sanitizeInboundText('a\0b\u0001c\td\r\ne\u007f\u0008')).toBe(
      'abc\td\ne',
    );
  });
  it('turns header line breaks into spaces and drops other controls', () => {
    expect(sanitizeInboundHeader('Hi\r\nBcc: x\0y\u2028z\tq', 200)).toBe(
      'Hi Bcc: xy z q',
    );
    expect(sanitizeInboundHeader('x'.repeat(300), 200)).toHaveLength(200);
  });
  it('normalizes poisoned message ids, subjects and bodies before persistence', () => {
    const mail = normalizeInboundMail({
      ...base,
      messageId: '<a\0b@example.test>',
      subject: 'Sub\0ject\r\nX: y',
      text: 'Body\0 text',
    });
    expect(mail.messageId).toBe('<ab@example.test>');
    expect(mail.subject).toBe('Subject X: y');
    expect(mail.text).toBe('Body text');
    expect(JSON.stringify(mail)).not.toContain('\\u0000');
  });
  it('rejects control characters in addresses and reports sanitized info', () => {
    try {
      normalizeInboundMail({ ...base, recipients: ['a\0@b.test'] });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(InboundMailRejection);
      expect((error as InboundMailRejection).code).toBe('invalid-address');
      expect((error as InboundMailRejection).info).toEqual({
        sender: 'alice@example.test',
        subject: 'Hilfe',
      });
    }
    expect(() => normalizeInboundMail({ ...base, text: '\0\u0001' })).toThrow(
      'empty-or-invalid-text',
    );
  });
});

describe('stripInboundReply', () => {
  const cases: [string, string, string][] = [
    [
      'EN top-posting',
      'Thanks, yes.\n\nOn Tue, Dec 1, 2026 at 9:00 AM Office <office@example.test> wrote:\n> Do you need a hotel?\n> Please confirm.',
      'Thanks, yes.',
    ],
    [
      'EN wrapped attribution',
      'Yes.\n\nOn Tue, Dec 1, 2026 at 9:00 AM Office Team <office@example.test>\nwrote:\n> Do you need a hotel?',
      'Yes.',
    ],
    [
      'DE top-posting',
      'Ja, bitte.\n\nAm 01.12.2026 um 09:00 schrieb Büro <buero@example.test>:\n> Brauchen Sie ein Hotel?',
      'Ja, bitte.',
    ],
    [
      'DE Apple/Thunderbird',
      'Ja.\n\nAm Di., 1. Dez. 2026 um 09:00 Uhr schrieb Büro:\n> Hotel?',
      'Ja.',
    ],
    [
      'Outlook original message',
      'Ja.\n\n-----Ursprüngliche Nachricht-----\nVon: Büro\nGesendet: Dienstag\nAn: x\nBetreff: Hotel\n\nBrauchen Sie…',
      'Ja.',
    ],
    [
      'Outlook header block',
      'Yes.\n\nFrom: Office <o@example.test>\nSent: Tuesday, December 1, 2026 9:00 AM\nTo: Alice\nSubject: Hotel\n\nDo you need…',
      'Yes.',
    ],
    [
      'final quote block without attribution',
      'Yes.\n> Hotel?\n> Please',
      'Yes.',
    ],
  ];
  for (const [name, text, expected] of cases)
    it('removes the quoted original: ' + name, () =>
      expect(stripInboundReply(text)).toBe(expected),
    );

  const keep: [string, string][] = [
    [
      'EN bottom-posting',
      'On Tue, Dec 1, 2026 at 9:00 AM Office <o@example.test> wrote:\n> Do you need a hotel?\n\nYes, two nights.',
    ],
    [
      'bottom-posting without attribution',
      '> Do you need a hotel?\nYes, two nights.',
    ],
    [
      'DE bottom-posting',
      'Am 01.12.2026 um 09:00 schrieb Büro <b@example.test>:\n> Brauchen Sie ein Hotel?\n\nJa, zwei Nächte.',
    ],
    [
      'inline answers',
      '> Do you need a hotel?\nYes.\n> How many nights?\nTwo.\n> Anything else?\nNo.',
    ],
    ['plain prose', 'Question\nRegards,\nAlice'],
  ];
  for (const [name, text] of keep)
    it('keeps everything: ' + name, () => {
      const result = stripInboundReply(text);
      expect(result).toBe(text);
    });

  it('keeps the full text when stripping would leave nothing', () => {
    expect(stripInboundReply('> only a quote\n> more')).toBe(
      '> only a quote\n> more',
    );
    expect(stripInboundReply('On Tue Alice wrote:\n> Hotel?\n> Please')).toBe(
      'On Tue Alice wrote:\n> Hotel?\n> Please',
    );
  });
  it('still removes a standard signature and unquoted originals', () => {
    expect(stripInboundReply('I wrote:\nkeep me\n-- \nsignature')).toBe(
      'I wrote:\nkeep me',
    );
    expect(
      stripInboundReply('Antwort\n\nAm Dienstag schrieb Alice:\nalt'),
    ).toBe('Antwort');
  });
});
