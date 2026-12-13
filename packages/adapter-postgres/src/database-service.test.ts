import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  connect: vi.fn(),
  release: vi.fn(),
  end: vi.fn(),
  migrate: vi.fn(),
}));
vi.mock('pg', () => ({
  Pool: class {
    connect = mocks.connect;
    end = mocks.end;
  },
}));
vi.mock('drizzle-orm/node-postgres', () => ({ drizzle: () => ({}) }));
vi.mock('drizzle-orm/node-postgres/migrator', () => ({
  migrate: mocks.migrate,
}));
import { migrate } from './database-service.js';

describe('migration lock lifetime', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.query.mockResolvedValue({});
    mocks.connect.mockResolvedValue({
      query: mocks.query,
      release: mocks.release,
    });
  });
  it('sets a bounded wait before acquiring the lock and releases it afterwards', async () => {
    await migrate('postgres://stub');
    expect(mocks.query.mock.calls.map(([sql]) => sql)).toEqual([
      "set lock_timeout = '60s'",
      'select pg_advisory_lock($1::bigint)',
      'select pg_advisory_unlock($1::bigint)',
    ]);
    expect(mocks.migrate).toHaveBeenCalledOnce();
    expect(mocks.release).toHaveBeenCalledOnce();
    expect(mocks.end).toHaveBeenCalledOnce();
  });
  it('fails closed on lock timeout without running migrations', async () => {
    mocks.query
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new Error('lock timeout'));
    await expect(migrate('postgres://stub')).rejects.toThrow('lock timeout');
    expect(mocks.migrate).not.toHaveBeenCalled();
    expect(mocks.release).toHaveBeenCalledOnce();
    expect(mocks.end).toHaveBeenCalledOnce();
  });
  it('ends the pool even when connecting fails', async () => {
    mocks.connect.mockRejectedValue(new Error('unavailable'));
    await expect(migrate('postgres://stub')).rejects.toThrow('unavailable');
    expect(mocks.end).toHaveBeenCalledOnce();
  });
});
