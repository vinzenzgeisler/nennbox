import { sql } from 'drizzle-orm';
import type { TransactionDatabase } from '../database.js';

/**
 * Transaction-local bypass of the archive read-only database guard for
 * server-owned system operations only: retention worker, hard event deletion,
 * tenant purge and person soft-delete. It is a plain transaction-local setting
 * (`set_config(..., true)`), so it ends with the transaction and never leaks to
 * pooled connections. It must only ever be called from adapter system paths,
 * never from a code path whose behavior is selected by request input.
 */
export async function enableArchiveSystemOp(
  tx: Pick<TransactionDatabase, 'execute'>,
): Promise<void> {
  // The setting name is a literal on purpose: the database guards read exactly
  // this name, and tests identify the call by its statement text.
  await tx.execute(sql`select set_config('app.event_maintenance', 'on', true)`);
}
