import { describe, it, expect } from 'vitest';
import {
  sourceMailReplyAddress,
  resolveSourceMailReplyAddress,
} from './inbound-mail-source-routing.js';
import { resolveTicketReplyAddress } from './inbound-mail-routing.js';
describe('original participant mail reply routes', () => {
  it('binds original mail, tenant, key and route kind', () => {
    const input = {
      key: 'a'.repeat(64),
      organizationId: '11111111-1111-4111-8111-111111111111',
      domain: 'reply.example.test',
    };
    const id = '22222222-2222-4222-8222-222222222222';
    const address = sourceMailReplyAddress({ ...input, outboxId: id });
    expect(resolveSourceMailReplyAddress(address, input)).toBe(id);
    expect(
      resolveTicketReplyAddress(address.replace(/^m\+/, 't+'), input),
    ).toBeNull();
    expect(
      resolveSourceMailReplyAddress(address, {
        ...input,
        organizationId: '33333333-3333-4333-8333-333333333333',
      }),
    ).toBeNull();
    expect(
      resolveSourceMailReplyAddress(address, { ...input, key: 'b'.repeat(64) }),
    ).toBeNull();
  });
});
