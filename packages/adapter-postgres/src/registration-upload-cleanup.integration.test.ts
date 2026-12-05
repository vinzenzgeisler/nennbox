import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase, migrate } from './database-service.js';
import { createRegistrationUploadCleanupRepository } from './registration-upload-cleanup.js';
import type { Database } from './database.js';

const url = process.env.NENNBOX_TEST_DATABASE_URL;

describe.skipIf(!url)('registration cleanup lease fencing', () => {
  let db: Database;
  let close: () => Promise<void>;
  const tenant = randomUUID();
  let repository: ReturnType<typeof createRegistrationUploadCleanupRepository>;

  beforeAll(async () => {
    await migrate(url!);
    const connection = await createDatabase(url!);
    db = connection.db;
    close = () => connection.pool.end();
    repository = createRegistrationUploadCleanupRepository(db);
  });

  afterAll(async () => {
    if (!db) return;
    await db.execute(
      sql`delete from registration_upload_cleanup where organization_id = ${tenant}`,
    );
    await close();
  });

  async function enqueue() {
    const objectId = randomUUID();
    await db.execute(
      sql`insert into registration_upload_cleanup(organization_id, object_id) values (${tenant}, ${objectId})`,
    );
    return objectId;
  }

  async function expire(objectId: string) {
    await db.execute(sql`update registration_upload_cleanup set claimed_until = now() - interval '1 second'
      where organization_id = ${tenant} and object_id = ${objectId}`);
  }

  async function state(objectId: string) {
    const result =
      await db.execute(sql`select claim_token, claimed_until from registration_upload_cleanup
      where organization_id = ${tenant} and object_id = ${objectId}`);
    return result.rows;
  }

  it('rotates tokens and rejects stale completion/release after replacement', async () => {
    const objectId = await enqueue();
    const [first] = await repository.claimPending(tenant, 1, 60_000);
    expect(first?.objectId).toBe(objectId);
    expect(first?.claimToken).toBeTruthy();
    expect(await repository.claimPending(tenant, 1, 60_000)).toEqual([]);
    await expire(objectId);
    const [replacement] = await repository.claimPending(tenant, 1, 60_000);
    expect(replacement?.claimToken).not.toBe(first!.claimToken);
    const before = await state(objectId);
    await repository.release(tenant, objectId, first!.claimToken);
    await repository.complete(tenant, objectId, first!.claimToken);
    expect(await state(objectId)).toEqual(before);
    await repository.complete(randomUUID(), objectId, replacement!.claimToken);
    expect(await state(objectId)).toEqual(before);
    await repository.release(tenant, objectId, replacement!.claimToken);
    expect(await state(objectId)).toEqual([
      { claim_token: null, claimed_until: null },
    ]);
    const [retry] = await repository.claimPending(tenant, 1, 60_000);
    expect(retry!.claimToken).not.toBe(replacement!.claimToken);
    await repository.complete(tenant, objectId, retry!.claimToken);
    expect(await state(objectId)).toEqual([]);
  });

  it('rejects expired ownership even before another worker replaces it', async () => {
    const objectId = await enqueue();
    const [claim] = await repository.claimPending(tenant, 1, 60_000);
    await expire(objectId);
    const before = await state(objectId);
    await repository.release(tenant, objectId, claim!.claimToken);
    await repository.complete(tenant, objectId, claim!.claimToken);
    expect(await state(objectId)).toEqual(before);
    const [replacement] = await repository.claimPending(tenant, 1, 60_000);
    await repository.complete(tenant, objectId, replacement!.claimToken);
    expect(await state(objectId)).toEqual([]);
  });
});
