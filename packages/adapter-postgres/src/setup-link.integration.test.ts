import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it, describe } from 'vitest';
import {
  organizationId,
  staticCanonicalOrigin,
  type RequestContext,
} from '@nennbox/core';
import { createDatabase } from './database-service.js';
import { createSetupLinkSender } from './setup-link.js';
import {
  organizations,
  userIdentities,
  organizationMemberships,
} from './schema/organization.js';
import { emailOutbox } from './mail-schema.js';
const url = process.env.NENNBOX_TEST_DATABASE_URL;
describe.skipIf(!url)('own-address setup mail', () => {
  let connection: Awaited<ReturnType<typeof createDatabase>>;
  const org = randomUUID();
  const person = randomUUID();
  const ctx: RequestContext = {
    deploymentMode: 'community',
    organizationId: organizationId(org),
    subject: { issuer: 'test', subject: person },
    permissions: new Set(['role:admin']),
    capabilities: new Set(),
    correlationId: randomUUID(),
  };
  beforeAll(async () => {
    connection = await createDatabase(url!);
    await connection.db
      .insert(organizations)
      .values({
        id: org,
        slug: org,
        name: 'Setup test',
        timezone: 'Europe/Berlin',
        locale: 'de',
      });
    await connection.db.insert(userIdentities).values({
      id: person,
      issuer: 'test',
      subject: person,
      email: 'self@example.test',
      emailVerified: true,
    });
    await connection.db
      .insert(organizationMemberships)
      .values({ organizationId: org, userIdentityId: person, role: 'admin' });
  });
  afterAll(async () => {
    if (!connection) return;
    await connection.db.delete(organizations).where(eq(organizations.id, org));
    await connection.db
      .delete(userIdentities)
      .where(eq(userIdentities.id, person));
    await connection.pool.end();
  });
  it('queues only the canonical app URL to self and limits separate sender instances', async () => {
    const sender = () =>
      createSetupLinkSender(
        connection.db,
        staticCanonicalOrigin('https://setup.example.test'),
      );
    const results = await Promise.all([sender()(ctx), sender()(ctx)]);
    expect(results.sort()).toEqual([204, 429]);
    const rows = await connection.db
      .select()
      .from(emailOutbox)
      .where(
        and(
          eq(emailOutbox.organizationId, org),
          eq(emailOutbox.recipient, 'self@example.test'),
        ),
      );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.variables).toEqual({
      subject: 'NENNBOX am Computer einrichten',
      body: 'Öffne NENNBOX am Computer, um deinen Verein und die Veranstaltung einzurichten:\n\nhttps://setup.example.test/app\n\nMelde dich dort mit deinem bestehenden Zugang an.',
    });
  });
});
