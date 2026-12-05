import { describe, expect, it, vi } from 'vitest';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { Pool } from 'pg';
import { createRequestContext, organizationId } from '@nennbox/core';
import { createEventRepository } from './events.js';

const ctx = createRequestContext({
  deploymentMode: 'community',
  organizationId: organizationId('10000000-0000-4000-8000-000000000001'),
  permissions: new Set(['event:write']),
  capabilities: new Set(),
  correlationId: 'atomic-cutoff',
});

describe('event transition write predicates', () => {
  it.each(['draft', 'closed'] as const)(
    'guards %s -> open with the persisted cutoff and database wall clock',
    async (from) => {
      const query = vi.fn().mockResolvedValue({ rows: [] });
      const db = drizzle({ client: { query } as unknown as Pool });
      const repository = createEventRepository(db);
      expect(
        await repository.transition!(ctx, 'event-id', from, 'open', new Date()),
      ).toBeNull();
      const [config, values] = query.mock.calls.find(([config]) =>
        config.text?.startsWith('update '),
      )!;
      const lockIndex = query.mock.calls.findIndex(([config]) =>
        config.text?.includes('for update'),
      );
      const updateIndex = query.mock.calls.findIndex(([config]) =>
        config.text?.startsWith('update '),
      );
      expect(lockIndex).toBeGreaterThan(0);
      expect(lockIndex).toBeLessThan(updateIndex);
      const predicate = config.text
        .split(' where ')[1]
        ?.split(' returning ')[0];
      expect(predicate).toContain('"event"."registration_closes_at" is null');
      expect(predicate).toContain(
        '"event"."registration_closes_at" > clock_timestamp()',
      );
      expect(predicate).toContain('"event"."organization_id" =');
      expect(predicate).toContain('"event"."id" =');
      expect(predicate).toContain('"event"."status" =');
      expect(values).toEqual(
        expect.arrayContaining([ctx.organizationId, 'event-id', from]),
      );
    },
  );
  it('guards completion by event end without applying the opening cutoff', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const repository = createEventRepository(
      drizzle({ client: { query } as unknown as Pool }),
    );
    await repository.transition!(ctx, 'event-id', 'open', 'closed', new Date());
    await repository.transition!(
      ctx,
      'event-id',
      'closed',
      'completed',
      new Date(),
    );
    for (const [config] of query.mock.calls.filter(([config]) =>
      config.text?.startsWith('update '),
    )) {
      expect(
        config.text.split(' where ')[1]?.split(' returning ')[0],
      ).not.toContain('registration_closes_at');
    }
    const updates = query.mock.calls.filter(([config]) =>
      config.text?.startsWith('update '),
    );
    expect(updates.at(-1)![0].text).toContain('ends_on" < (clock_timestamp()');
  });
});
