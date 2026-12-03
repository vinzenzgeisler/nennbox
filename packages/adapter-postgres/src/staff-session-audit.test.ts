import { describe, expect, it, vi } from 'vitest';
import { drizzle } from 'drizzle-orm/node-postgres';
import { getTableConfig, PgDialect } from 'drizzle-orm/pg-core';
import type { Pool } from 'pg';
import { staffEmailAudit } from './staff-email-code-schema.js';

const now = new Date('2026-12-03T10:00:00Z');
const accountId = '00000000-0000-4000-8000-000000000001';
const sessionId = '00000000-0000-4000-8000-000000000002';
const organizationId = '00000000-0000-4000-8000-000000000003';
const actions = ['session-issued', 'session-revoked', 'setup-claimed'] as const;

describe('staff authentication audit persistence (no database)', () => {
  it('extends the existing global audit with nullable UUID correlations, no foreign keys or secrets', () => {
    const config = getTableConfig(staffEmailAudit);
    expect(config.columns.map((column) => column.name)).toEqual([
      'id',
      'action',
      'outcome',
      'occurred_at',
      'account_id',
      'session_id',
      'organization_id',
    ]);
    for (const name of ['account_id', 'session_id', 'organization_id']) {
      const column = config.columns.find(
        (candidate) => candidate.name === name,
      )!;
      expect(column.getSQLType()).toBe('uuid');
      expect(column.notNull).toBe(false);
    }
    expect(config.foreignKeys).toEqual([]);
    const actionCheck = config.checks.find(
      (check) => check.name === 'staff_email_audit_action_check',
    )!;
    const sql = new PgDialect().sqlToQuery(actionCheck.value).sql;
    for (const action of ['request', 'redeem', ...actions])
      expect(sql).toContain("'" + action + "'");
    expect(config.indexes.map((index) => index.config.name)).toContain(
      'staff_email_audit_time_idx',
    );
  });

  it.each(actions)(
    'writes %s with accepted outcome and only allowlisted correlations in the caller transaction',
    async (action) => {
      const { auditStaffAuth } = await import('./staff-session-audit.js');
      const calls: Array<{ sql: string; params: unknown[] }> = [];
      const query = vi.fn(
        async (config: { text: string }, params: unknown[]) => {
          calls.push({ sql: config.text, params });
          return { rows: [] };
        },
      );
      const db = drizzle({ client: { query } as unknown as Pool });
      await db.transaction(async (tx) => {
        const input = {
          action,
          accountId,
          sessionId,
          organizationId,
          now,
          tokenHash: 'secret-token-hash',
          email: 'secret@example.test',
          proof: 'secret-proof',
        };
        await auditStaffAuth(tx, input);
      });
      expect(calls.map((call) => call.sql)).toEqual([
        'begin',
        expect.stringMatching(/^insert into "staff_email_audit"/),
        'commit',
      ]);
      expect(calls[1]!.params).toEqual([
        action,
        'accepted',
        now.toISOString(),
        accountId,
        sessionId,
        organizationId,
      ]);
    },
  );

  it('supports absent correlations without inventing account or tenant identity', async () => {
    const { auditStaffAuth } = await import('./staff-session-audit.js');
    const values = vi.fn(async () => undefined);
    const insert = vi.fn(() => ({ values }));
    await auditStaffAuth(
      { insert } as unknown as Parameters<typeof auditStaffAuth>[0],
      {
        action: 'session-revoked',
        now,
      },
    );
    expect(insert).toHaveBeenCalledWith(staffEmailAudit);
    expect(values).toHaveBeenCalledWith({
      action: 'session-revoked',
      outcome: 'accepted',
      occurredAt: now,
      accountId: null,
      sessionId: null,
      organizationId: null,
    });
  });

  it('propagates persistence errors so the enclosing mutation rolls back', async () => {
    const { auditStaffAuth } = await import('./staff-session-audit.js');
    const queries: string[] = [];
    const failure = new Error('audit unavailable');
    const query = vi.fn(async (config: { text: string }) => {
      queries.push(config.text);
      if (config.text.startsWith('insert')) throw failure;
      return { rows: [] };
    });
    const db = drizzle({ client: { query } as unknown as Pool });
    await expect(
      db.transaction((tx) =>
        auditStaffAuth(tx, {
          action: 'setup-claimed',
          accountId,
          organizationId,
          now,
        }),
      ),
    ).rejects.toMatchObject({ cause: failure });
    expect(queries).toEqual([
      'begin',
      expect.stringMatching(/^insert into "staff_email_audit"/),
      'rollback',
    ]);
  });
});
