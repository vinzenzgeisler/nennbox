import { describe, expect, it, vi } from 'vitest';
import {
  createStaffEmailCodeCrypto,
  type StaffEmailDeliveryTransaction,
} from '@nennbox/adapter-postgres';
import {
  createStaffEmailCodeTask,
  renderStaffEmailCode,
} from './staff-email-code.js';

const now = new Date('2026-12-02T10:00:00Z');
const id = '00000000-0000-4000-8000-000000000001';
function fixture() {
  const crypto = createStaffEmailCodeCrypto('b'.repeat(64));
  const recipient = 'staff@example.test';
  const issued = crypto.issue(recipient);
  const row = {
    id,
    recipient,
    challengeId: issued.id,
    locale: 'de' as const,
    expiresAt: new Date(+now + 600_000),
    idempotencyKey: 'staff-email-code:' + issued.id,
    sealedCode: issued.sealedCode,
    attempts: 0,
    availableAt: now,
  };
  const tx = {
    row,
    current: vi.fn(async () => true),
    remove: vi.fn(async () => {}),
    retry: vi.fn(async () => {}),
  };
  const repository = {
    transact: vi.fn(
      async (
        _id: string,
        run: (t: StaffEmailDeliveryTransaction) => Promise<void>,
      ) => run(tx),
    ),
  };
  const mail = {
    send: vi.fn<(message: unknown) => Promise<void>>(async () => {}),
  };
  const openDelivery = vi.fn(crypto.openDelivery);
  const task = createStaffEmailCodeTask({
    repository,
    mail,
    openDelivery,
    now: () => now,
  });
  return { row, tx, repository, mail, task, openDelivery };
}
describe('deployment email-code delivery (no SMTP or DB)', () => {
  it('decrypts only after current challenge check, sends without tenant and deletes the envelope', async () => {
    const f = fixture();
    await f.task({ outboxId: id });
    expect(f.tx.current).toHaveBeenCalledWith(now);
    expect(f.tx.current.mock.invocationCallOrder[0]).toBeLessThan(
      f.openDelivery.mock.invocationCallOrder[0]!,
    );
    expect(f.mail.send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: f.row.recipient,
        subject: 'Dein Anmeldecode',
      }),
    );
    expect(f.mail.send.mock.calls[0]![0]).not.toHaveProperty('organizationId');
    expect(f.tx.remove).toHaveBeenCalledOnce();
    expect(f.tx.retry).not.toHaveBeenCalled();
  });
  it.each(['consumed', 'replaced', 'expired', 'exhausted'])(
    'drops %s challenge without opening or sending',
    async () => {
      const f = fixture();
      f.tx.current.mockResolvedValue(false);
      await f.task({ outboxId: id });
      expect(f.openDelivery).not.toHaveBeenCalled();
      expect(f.mail.send).not.toHaveBeenCalled();
      expect(f.tx.remove).toHaveBeenCalledOnce();
    },
  );
  it('retries transport failures with shared backoff and no error or plaintext persistence', async () => {
    const f = fixture();
    f.mail.send.mockRejectedValue(new Error('sensitive SMTP body 123456'));
    await f.task({ outboxId: id });
    expect(f.tx.retry).toHaveBeenCalledWith(1, new Date(+now + 30_000));
    expect(f.tx.remove).not.toHaveBeenCalled();
    expect(JSON.stringify(f.tx.retry.mock.calls)).not.toContain('123456');
  });
  it.each(['attempts', 'expiry'])(
    'purges terminal envelope at %s limit',
    async (limit) => {
      const f = fixture();
      if (limit === 'attempts') f.row.attempts = 4;
      else f.row.expiresAt = new Date(+now + 30_000);
      f.mail.send.mockRejectedValue(new Error('private'));
      await f.task({ outboxId: id });
      expect(f.tx.remove).toHaveBeenCalledOnce();
      expect(f.tx.retry).not.toHaveBeenCalled();
    },
  );
  it('does not send an early duplicate job or a missing row', async () => {
    const f = fixture();
    f.row.availableAt = new Date(+now + 1);
    await f.task({ outboxId: id });
    await createStaffEmailCodeTask({
      ...f,
      repository: { transact: async (_id, run) => run({ ...f.tx, row: null }) },
    })({ outboxId: id });
    expect(f.mail.send).not.toHaveBeenCalled();
  });
  it('purges tampered ciphertext after bounded failures without leaking errors', async () => {
    const f = fixture();
    f.row.sealedCode = 'tampered';
    f.row.attempts = 4;
    await f.task({ outboxId: id });
    expect(f.mail.send).not.toHaveBeenCalled();
    expect(f.tx.remove).toHaveBeenCalledOnce();
  });
  it('redacts infrastructure failures for Graphile retries', async () => {
    const f = fixture();
    f.tx.retry.mockRejectedValue(new Error('private SQL params'));
    f.mail.send.mockRejectedValue(new Error('private SMTP'));
    await expect(f.task({ outboxId: id })).rejects.toThrow(
      'Staff email delivery unavailable',
    );
  });
  it.each([
    null,
    [],
    {},
    { outboxId: 'bad' },
    { outboxId: id, organizationId: 'tenant' },
    { outboxId: id, code: '123456' },
  ])('ignores malformed or tenant payload %j', async (payload) => {
    const f = fixture();
    await f.task(payload);
    expect(f.repository.transact).not.toHaveBeenCalled();
  });
  it('renders DE/EN fixed copy and rejects unsafe substitution', () => {
    expect(renderStaffEmailCode('012345', 'en').text).toContain('012345');
    expect(renderStaffEmailCode('012345', 'de').text).toContain('012345');
    expect(() => renderStaffEmailCode('<html>', 'en')).toThrow();
  });
});
