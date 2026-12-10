import type { Pool } from 'pg';
import {
  configureParticipantAccessKey,
  deriveParticipantAccessToken,
  deriveParticipantStepUpCode,
} from './participant-access-key.js';

/** Test-only key: the same one configures the minting side and rebuilds what the worker would derive. */
export const TEST_PARTICIPANT_ACCESS_KEY = 'ab'.repeat(32);
export const useTestParticipantAccessKey = () =>
  configureParticipantAccessKey(TEST_PARTICIPANT_ACCESS_KEY);

const lastVariables = async (
  pool: Pool,
  organizationId: string,
  templateKey: string,
) => {
  const {
    rows: [row],
  } = await pool.query(
    'SELECT variables FROM email_outbox WHERE organization_id=$1 AND template_key=$2 ORDER BY created_at DESC, id DESC LIMIT 1',
    [organizationId, templateKey],
  );
  return (row?.variables ?? null) as Record<string, string> | null;
};

/** The bearer the worker would put into the latest mail of this template, rebuilt from the outbox nonce. */
export const mailTokenOf = async (
  pool: Pool,
  organizationId: string,
  templateKey = 'driver-portal-link',
) => {
  const variables = await lastVariables(pool, organizationId, templateKey);
  if (!variables?.accessNonce) throw new Error('No access nonce in the outbox');
  return deriveParticipantAccessToken(
    TEST_PARTICIPANT_ACCESS_KEY,
    variables.accessNonce,
  );
};

/** The six digits the worker would put into the latest step-up mail. */
export const stepUpCodeOf = async (pool: Pool, organizationId: string) => {
  const variables = await lastVariables(
    pool,
    organizationId,
    'driver-portal-stepup',
  );
  if (!variables?.accessNonce) throw new Error('No access nonce in the outbox');
  return deriveParticipantStepUpCode(
    TEST_PARTICIPANT_ACCESS_KEY,
    variables.accessNonce,
  );
};
