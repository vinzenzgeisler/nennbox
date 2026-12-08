import type { createDatabase } from '@nennbox/adapter-postgres';
import type { rows as demoRows } from './community-demo-data.js';
import { seedDemoDocuments } from './community-demo-documents.js';
import { seedDemoMessages } from './community-demo-messages.js';
import { seedDemoPayments } from './community-demo-payments.js';

type Db = Awaited<ReturnType<typeof createDatabase>>['db'];

/** Records that sit on top of the seeded entries: documents, messages and payment history. */
export async function seedDemoExtras(
  db: Db,
  ctx: Parameters<typeof seedDemoDocuments>[1],
  organizationId: string,
  event: { id: string; slug: string },
  rows: typeof demoRows,
) {
  await seedDemoPayments(db, organizationId, event.id);
  await seedDemoDocuments(db, ctx, event.id, rows);
  await seedDemoMessages(db, ctx, event.id, event.slug);
}
