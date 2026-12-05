import { describe, expect, it } from 'vitest';
import { assertTicketStatus, validateTicketText } from './tickets.js';
describe('ticket input boundaries', () => {
  it('accepts only supported statuses', () => {
    for (const status of ['open', 'waiting_participant', 'resolved'])
      expect(() => assertTicketStatus(status)).not.toThrow();
    expect(() => assertTicketStatus('closed')).toThrow();
  });
  it('trims text and bounds free-form content', () => {
    expect(validateTicketText(' Subject ', 'subject')).toBe('Subject');
    expect(() => validateTicketText(' ', 'body')).toThrow();
    expect(() => validateTicketText('x'.repeat(201), 'subject')).toThrow();
    expect(() => validateTicketText('x'.repeat(20001), 'body')).toThrow();
  });
});
