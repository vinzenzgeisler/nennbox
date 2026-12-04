import { describe, expect, it, vi } from 'vitest';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { Pool } from 'pg';
import { createMailOutboxRepository } from './mail-outbox.js';

const tenant = '00000000-0000-4000-8000-000000000001';
const eventId = '00000000-0000-4000-8000-000000000002';
const orgLogo = '00000000-0000-4000-8000-000000000003';
const eventLogo = '00000000-0000-4000-8000-000000000004';
function fixture(rows: unknown[][][]) {
  const calls: { sql: string; params: unknown[] }[] = [];
  const query = vi.fn(async (config: { text: string }, params: unknown[]) => {
    calls.push({ sql: config.text, params });
    expect(rows.length).toBeGreaterThan(0);
    return { rows: rows.shift()! };
  });
  const db = drizzle({ client: { query } as unknown as Pool });
  return { repository: createMailOutboxRepository(db), calls, rows };
}
const organization = (config: unknown = null) => [
  'Club',
  'club@example.test',
  null,
  null,
  config,
];

describe('mail branding SQL contract (scripted pg only)', () => {
  it('falls back to the club address when the event has none', async () => {
    const row = [...organization(), 'Vereinsweg 1, 12345 Ort'];
    const f = fixture([[row], [[null, null]]]);
    expect(
      await f.repository.branding({ organizationId: tenant }, eventId),
    ).toMatchObject({ address: 'Vereinsweg 1, 12345 Ort' });
  });

  it('merges event branding over club defaults and reads club legal sources', async () => {
    const row = organization({
      branding: { primaryColor: '#112233', logoLightObjectId: orgLogo },
    });
    row[2] = 'https://club.example.test/imprint';
    row[3] = 'https://club.example.test/privacy';
    const f = fixture([
      [row],
      [
        [
          'Club street 1',
          {
            branding: { primaryColor: '#abcdef', logoLightObjectId: eventLogo },
          },
        ],
      ],
    ]);
    expect(
      await f.repository.branding({ organizationId: tenant }, eventId),
    ).toEqual({
      name: 'Club',
      contactEmail: 'club@example.test',
      address: 'Club street 1',
      color: '#abcdef',
      logoObjectId: eventLogo,
      imprintUrl: row[2],
      privacyUrl: row[3],
    });
    expect(f.calls[0]!.params).toEqual([tenant, 1]);
    expect(f.calls[1]!.sql).toContain('"event"."organization_id" = $1');
    expect(f.calls[1]!.sql).toContain('"event"."id" = $2');
    expect(f.calls[1]!.params).toEqual([tenant, eventId, 1]);
    expect(f.rows).toEqual([]);
  });

  it('inherits unoverridden properties but honors explicit logo removal', async () => {
    const f = fixture([
      [
        organization({
          branding: { primaryColor: '#112233', logoLightObjectId: orgLogo },
        }),
      ],
      [[null, { branding: { logoLightObjectId: null } }]],
    ]);
    expect(
      await f.repository.branding({ organizationId: tenant }, eventId),
    ).toEqual({
      name: 'Club',
      contactEmail: 'club@example.test',
      color: '#112233',
    });
  });

  it('uses only club defaults for a missing or foreign event', async () => {
    const f = fixture([
      [
        organization({
          branding: { primaryColor: '#112233', logoLightObjectId: orgLogo },
        }),
      ],
      [],
    ]);
    expect(
      await f.repository.branding({ organizationId: tenant }, eventId),
    ).toEqual({
      name: 'Club',
      contactEmail: 'club@example.test',
      color: '#112233',
      logoObjectId: orgLogo,
    });
  });

  it('does not query an event or invent logos or legal URLs for organization-only mail', async () => {
    const f = fixture([[organization()]]);
    expect(
      await f.repository.branding({ organizationId: tenant }, null),
    ).toEqual({
      name: 'Club',
      contactEmail: 'club@example.test',
    });
    expect(f.calls).toHaveLength(1);
  });

  it('returns no branding for a missing organization', async () => {
    const f = fixture([[]]);
    expect(
      await f.repository.branding({ organizationId: tenant }, eventId),
    ).toEqual({});
    expect(f.calls).toHaveLength(1);
  });

  it('ignores malformed branding fields', async () => {
    const f = fixture([
      [
        organization({
          branding: {
            primaryColor: 'red',
            logoLightObjectId: 'not-an-object-id',
          },
        }),
      ],
    ]);
    expect(
      await f.repository.branding({ organizationId: tenant }, null),
    ).toEqual({
      name: 'Club',
      contactEmail: 'club@example.test',
    });
  });
});
