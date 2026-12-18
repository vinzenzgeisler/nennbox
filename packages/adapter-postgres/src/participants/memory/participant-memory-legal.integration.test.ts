import { describe, it, expect } from 'vitest';
import { eq } from 'drizzle-orm';
import {
  defaultParticipantMemoryRetention,
  legalTemplateVersion,
  participantMemoryConsentTerms,
} from '@nennbox/core';
import {
  createDatabase,
  migrate,
  participantMemoryConsents,
  participantMemoryProfiles,
  createParticipantMemoryCleanup,
  createLegalTextRepository,
} from '../../index.js';
import { memoryFixture, adminContext } from './participant-memory-fixture.js';
const url = process.env.NENNBOX_TEST_DATABASE_URL;

describe.skipIf(!url)('adopted participant memory consent', () => {
  it('records the offered exact text and requires fresh consent after adoption changes', async () => {
    await migrate(url!);
    const { db, pool } = await createDatabase(url!);
    try {
      const fx = memoryFixture(db, []);
      const t = await fx.tenant('Legal memory');
      const email = 'legal-memory@example.test';
      await fx.registration(t, { email });
      const s = await fx.enableAndSignIn(t, email);
      const repo = createLegalTextRepository(db);
      const first = await repo.adopt(adminContext(t.org.id), 'memory', {
        templateVersion: legalTemplateVersion,
        text: 'Eigene freiwillige Memory-Einwilligung 1',
      });
      const shown = await s.memory.view(s.ctx, s.identity!, 'bergpreis-2030');
      expect(shown?.consent).toMatchObject({
        granted: false,
        wordingVersion: 'org:' + first.id,
        terms: { de: first.text, en: first.text },
      });
      expect(
        await s.memory.grantConsent(
          s.ctx,
          s.identity!,
          participantMemoryConsentTerms.version,
        ),
      ).toBe(false);
      expect(
        await s.memory.grantConsent(s.ctx, s.identity!, 'org:' + first.id),
      ).toBe(true);
      const [evidence] = await db
        .select()
        .from(participantMemoryConsents)
        .where(eq(participantMemoryConsents.organizationId, t.org.id));
      expect(evidence?.wordingVersion).toBe('org:' + first.id);
      expect(evidence?.wordingText).toEqual({ de: first.text, en: first.text });
      expect(evidence?.wordingHash).toMatch(/^[a-f0-9]{64}$/);
      const next = await repo.adopt(adminContext(t.org.id), 'memory', {
        templateVersion: legalTemplateVersion,
        text: 'Eigene freiwillige Memory-Einwilligung 2',
      });
      const changed = await s.memory.view(s.ctx, s.identity!, 'bergpreis-2030');
      expect(changed?.consent).toMatchObject({
        granted: false,
        wordingVersion: 'org:' + next.id,
      });
      expect(
        await s.memory.grantConsent(s.ctx, s.identity!, 'org:' + first.id),
      ).toBe(false);
      const cleanup = createParticipantMemoryCleanup(
        db,
        defaultParticipantMemoryRetention,
      );
      const now = new Date();
      expect(
        (await cleanup.cleanupOrganization(t.org.id, now)).consentsClosed,
      ).toBe(1);
      const [closed] = await db
        .select()
        .from(participantMemoryConsents)
        .where(eq(participantMemoryConsents.id, evidence!.id));
      expect(closed).toMatchObject({
        email: null,
        ownerPersonId: null,
        revokedReason: 'superseded',
        revokedAt: now,
      });
      expect(
        await db
          .select()
          .from(participantMemoryProfiles)
          .where(eq(participantMemoryProfiles.organizationId, t.org.id)),
      ).toHaveLength(0);
      expect(
        (await cleanup.cleanupOrganization(t.org.id, now)).consentsClosed,
      ).toBe(0);
      expect(
        await s.memory.grantConsent(s.ctx, s.identity!, 'org:' + next.id),
      ).toBe(true);
      expect(
        (await s.memory.view(s.ctx, s.identity!, 'bergpreis-2030'))?.consent
          .granted,
      ).toBe(true);
    } finally {
      await pool.end();
    }
  });
});
