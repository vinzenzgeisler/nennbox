import pg from 'pg';

/**
 * Direct database access for browser specs that must reach a state the UI
 * cannot produce quickly (for example a step-up window that ran out). The
 * smoke runners export `DATABASE_URL` of their throwaway database.
 */
export async function withDatabase<T>(
  run: (query: pg.Client['query']) => Promise<T>,
) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set for this browser spec');
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    return await run(client.query.bind(client) as pg.Client['query']);
  } finally {
    await client.end();
  }
}

/** Simulate elapsed resend cooldown only for this fixture's consumed sign-in proof. */
export const expireConsumedStaffCodeCooldown = (email: string) =>
  withDatabase(async (query) => {
    const result = await query(
      `UPDATE staff_email_challenge
       SET created_at = created_at - interval '2 minutes',
           expires_at = expires_at - interval '2 minutes',
           consumed_at = consumed_at - interval '2 minutes'
       WHERE email = $1 AND consumed_at IS NOT NULL`,
      [email],
    );
    if (result.rowCount !== 1)
      throw new Error('Expected exactly one consumed fixture mail proof');
  });

/** Lets the step-up of every portal session of one contact address run out. */
export const expireStepUp = (contactEmail: string) =>
  withDatabase((query) =>
    query(
      `UPDATE driver_portal_session SET step_up_expires_at = now() - interval '1 second'
       WHERE registration_group_id IN (SELECT id FROM registration_group WHERE contact_email = $1)`,
      [contactEmail],
    ),
  );
