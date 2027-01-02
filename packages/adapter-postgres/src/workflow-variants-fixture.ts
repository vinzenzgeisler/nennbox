import { expect } from 'vitest';
import { sql } from 'drizzle-orm';
import {
  permissionsForRole,
  staticCanonicalOrigin,
  transitionEntry,
} from '@nennbox/core';
import { createDatabase } from './database-service.js';
import { seedPaths } from './entry-status-path-fixture.js';
import { createPublicRegistrationService } from './public-registration-service.js';
import { createStartNumberService } from './start-number-service.js';
import { createEntryRepository } from './entry-repository.js';
import { createEntryWorkflowRepository } from './entry-workflow.js';
import {
  variantWorkflow,
  type WorkflowVariant,
} from './workflow-variants-config.js';

export type VariantDatabase = Awaited<ReturnType<typeof createDatabase>>;
export type VariantFixture = Awaited<ReturnType<typeof variantFixture>>;
export const fee = 4200;

export async function variantFixture(
  handle: VariantDatabase,
  variant: WorkflowVariant,
) {
  const { db, pool } = handle;
  const s = await seedPaths(db, pool, 'variants-498', {
    waitlist: variant.waitlist,
  });
  const ctx = { ...s.ctx, permissions: permissionsForRole('admin') };
  const workflow = variantWorkflow(variant);
  try {
    // Fixture-only replacement, before any public entry exists. Runtime changes
    // below always use preview + confirmation + the real workflow repository.
    await pool.query(
      'UPDATE entry_workflow_revision SET workflow=$1 WHERE id=$2',
      [JSON.stringify(workflow), s.revision],
    );
    await pool.query(
      "UPDATE event SET waiver_mode=$1, registration_form_config=$2, starts_on=(now() AT TIME ZONE 'Europe/Berlin')::date + 30, ends_on=(now() AT TIME ZONE 'Europe/Berlin')::date + 30 WHERE id=$3",
      [
        variant.waiver,
        JSON.stringify({
          payments: {
            onlineEnabled: variant.method === 'online',
            onlineMethods: ['card'],
            bankTransfer: variant.method === 'transfer',
            onSite: variant.method === 'cash',
          },
        }),
        s.event.id,
      ],
    );
    await pool.query(
      'INSERT INTO event_class_pricing_rule(organization_id,event_id,class_id,base_cents) VALUES($1,$2,$3,$4)',
      [s.org.id, s.event.id, s.klass.id, fee],
    );
    await pool.query(
      'INSERT INTO event_payment_settings(organization_id,event_id,invoice_basis) VALUES($1,$2,$3)',
      [
        s.org.id,
        s.event.id,
        variant.timing === 'before' ? 'registration' : 'admission',
      ],
    );
    await createStartNumberService(db).configure(
      ctx,
      s.event.id,
      [
        {
          classId: s.klass.id,
          from: 1,
          to: 20,
          reserved: [],
          mode: 'automatic',
        },
      ],
      { automaticPromotion: true, confirmationHours: 48 },
    );
  } catch (error) {
    await s.cleanup();
    throw error;
  }
  const service = createPublicRegistrationService(db, {
    canonicalOrigin: staticCanonicalOrigin('https://variants.example.test'),
  });
  const entries = createEntryRepository(db);
  const workflows = createEntryWorkflowRepository(db);
  let sequence = 0;
  const numbers = new Map<string, string>();
  const submit = async () => {
    const n = sequence++;
    const payload = {
      submissionId: crypto.randomUUID(),
      formVersion: '1.0' as const,
      language: 'de' as const,
      eventSlug: s.slug,
      person: {
        firstName: 'Variant',
        lastName: String(n),
        dateOfBirth: '1990-01-01',
        email: crypto.randomUUID() + '@example.test',
      },
      entries: [
        {
          classId: s.klass.id,
          requestedStartNumber: null,
          vehicle: { make: 'T', model: 'C', year: 2000, registration: null },
        },
      ],
      consents: [],
    };
    const response = await service.submit(ctx, s.slug, payload);
    // Transport retry must not create another group, entry, number or invoice.
    expect(await service.submit(ctx, s.slug, payload)).toEqual(response);
    expect(response.entries).toHaveLength(1);
    expect(response.invoiceId).toBeTruthy();
    const entryId = response.entries[0]!.entryId;
    const number = (
      await pool.query(
        'SELECT assigned_start_number AS number FROM entry WHERE id=$1',
        [entryId],
      )
    ).rows[0].number as string | null;
    expect(number).not.toBeNull();
    numbers.set(entryId, number!);
    return {
      entryId: response.entries[0]!.entryId,
      invoiceId: response.invoiceId!,
      response,
    };
  };
  const move = async (id: string, to: string) => {
    const result = await transitionEntry(
      ctx,
      id,
      'acceptance',
      to,
      'quality-gate',
      'variant lifecycle',
      { entries, workflows },
    );
    expect(result, 'transition must remain operable').not.toBeNull();
    return result!;
  };
  return {
    ...s,
    ...handle,
    ctx,
    variant,
    workflow,
    numbers,
    service,
    entries,
    workflows,
    submit,
    move,
    cleanup: async () => {
      // Same transaction-scoped cleanup as the existing bank/cash fixtures.
      await db.transaction(async (tx) => {
        await tx.execute(
          sql`select set_config('app.event_maintenance','on',true)`,
        );
        await tx.execute(
          sql`delete from email_outbox where organization_id = ${s.org.id}`,
        );
        await tx.execute(
          sql`delete from event where organization_id = ${s.org.id}`,
        );
        await tx.execute(sql`delete from organization where id = ${s.org.id}`);
      });
    },
  };
}
