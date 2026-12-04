import { describe, expect, it, vi } from 'vitest';
import { getTableColumns } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { Pool } from 'pg';
import { createRequestContext, organizationId } from '@nennbox/core';
import { createOrganizationRepository } from './organization.js';
import { organizations } from './schema/organization.js';

describe('organization legal links (scripted pg only)', () => {
  it('maps legal URLs and updates/clears them in the current tenant only', async () => {
    const id = organizationId('00000000-0000-4000-8000-000000000001');
    const imprintUrl = 'https://club.example.test/imprint';
    const source: Record<string, unknown> = {
      id,
      slug: 'club',
      name: 'Club',
      status: 'active',
      contactEmail: null,
      websiteUrl: null,
      imprintUrl,
      privacyUrl: null,
      timezone: 'UTC',
      locale: 'de',
      currency: 'EUR',
    };
    const calls: { sql: string; params: unknown[] }[] = [];
    const query = vi.fn(async (config: { text: string }, params: unknown[]) => {
      calls.push({ sql: config.text, params });
      return {
        rows: [
          Object.keys(getTableColumns(organizations)).map(
            (key) => source[key] ?? null,
          ),
        ],
      };
    });
    const db = drizzle({ client: { query } as unknown as Pool });
    const repository = createOrganizationRepository(db);
    const ctx = createRequestContext({
      deploymentMode: 'community',
      organizationId: id,
      permissions: new Set(),
      capabilities: new Set(),
      correlationId: 'test',
    });
    expect(await repository.getById(ctx)).toMatchObject({
      imprintUrl,
      privacyUrl: null,
    });
    const patch = { name: 'Club', imprintUrl, privacyUrl: null };
    expect(await repository.update(ctx, patch)).toMatchObject({
      imprintUrl,
      privacyUrl: null,
    });
    expect(calls[1]!.sql).toContain('"imprint_url" = $');
    expect(calls[1]!.sql).toContain('"privacy_url" = $');
    expect(calls[1]!.sql).toContain('where "organization"."id" = $');
    expect(calls[1]!.params).toContain(imprintUrl);
    expect(calls[1]!.params).toContain(null);
    expect(calls[1]!.params.at(-1)).toBe(id);
  });
});
