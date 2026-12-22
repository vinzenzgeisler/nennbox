import { beforeEach, expect, it, vi } from 'vitest';
import { organizationId, type RequestContext } from '@nennbox/core';
import type { Database } from './database.js';
const { consume, enqueue } = vi.hoisted(() => ({
  consume: vi.fn(),
  enqueue: vi.fn(),
}));
vi.mock('./registration-rate-limits.js', () => ({
  createPostgresRegistrationRateLimiter: () => ({ consume }),
}));
vi.mock('./mail-outbox.js', () => ({ enqueueMailOutbox: enqueue }));
import { createSupportRequestSender } from './support-request.js';
const context: RequestContext = {
  deploymentMode: 'community',
  organizationId: organizationId('org-a'),
  subject: { issuer: 'nennbox', subject: 'account-a' },
  permissions: new Set(['organization:read']),
  capabilities: new Set(),
  correlationId: 'request-a',
};
function setup(
  identity: { email: string | null; verified: boolean } | null = {
    email: 'member@example.test',
    verified: true,
  },
) {
  const where = vi.fn(async () => (identity ? [identity] : []));
  const tx = {
    select: () => ({ from: () => ({ innerJoin: () => ({ where }) }) }),
  };
  const transaction = vi.fn(async (fn: (value: typeof tx) => Promise<number>) =>
    fn(tx),
  );
  const db = { transaction } as unknown as Database;
  return {
    send: createSupportRequestSender(db, 'support@example.test'),
    db,
    tx,
    where,
    transaction,
  };
}
beforeEach(() => {
  vi.clearAllMocks();
  consume.mockResolvedValue({ allowed: true });
  enqueue.mockResolvedValue('outbox-a');
});
it('queues the fixed destination and verified account reply-to in one transaction', async () => {
  const h = setup();
  expect(
    await h.send(context, { subject: 'Help', message: 'First\nsecond' }),
  ).toBe(202);
  expect(consume).toHaveBeenCalledWith('org-a:nennbox:account-a', [
    { key: 'support-request', limit: 3, windowMs: 60_000 },
  ]);
  expect(enqueue).toHaveBeenCalledWith(
    h.db,
    'org-a',
    expect.objectContaining({
      templateKey: 'support-request',
      recipient: 'support@example.test',
      correlationId: 'request-a',
      variables: {
        subject: 'NENNBOX Support: Help',
        body: 'Organisation: org-a\nAntwort an: member@example.test\n\nFirst\nsecond',
        replyTo: 'member@example.test',
      },
    }),
    h.tx,
  );
  expect(h.transaction).toHaveBeenCalledOnce();
});
it.each([
  null,
  { email: null, verified: true },
  { email: 'unverified@example.test', verified: false },
  { email: 'member@example.test\r\nBcc: other@example.test', verified: true },
])('refuses missing membership or invalid email: %j', async (identity) => {
  expect(
    await setup(identity).send(context, {
      subject: 'Help',
      message: 'Details',
    }),
  ).toBe(identity === null ? 403 : 503);
  expect(enqueue).not.toHaveBeenCalled();
});
it('does not queue after the persistent budget is exhausted', async () => {
  consume.mockResolvedValue({ allowed: false });
  const h = setup();
  expect(await h.send(context, { subject: 'Help', message: 'Details' })).toBe(
    429,
  );
  expect(h.transaction).not.toHaveBeenCalled();
  expect(enqueue).not.toHaveBeenCalled();
});
it('requires a permitted account subject', async () => {
  expect(
    await setup().send(
      { ...context, permissions: new Set() },
      { subject: 'Help', message: 'Details' },
    ),
  ).toBe(403);
  expect(consume).not.toHaveBeenCalled();
});
it('propagates enqueue failure so the transaction rolls back instead of claiming acceptance', async () => {
  enqueue.mockRejectedValue(new Error('queue unavailable'));
  await expect(
    setup().send(context, { subject: 'Help', message: 'Details' }),
  ).rejects.toThrow('queue unavailable');
});
