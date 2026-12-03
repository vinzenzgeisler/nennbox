import { renderMailLayout } from './mail-layout.js';
import {
  cleanupStaffEmailCodes,
  type Database,
  type StaffEmailDeliveryRepository,
} from '@nennbox/adapter-postgres';
import type { DeploymentMailProvider } from '@nennbox/core';
import { mailRetryAt } from './mail-retry.js';

export function renderStaffEmailCode(code: string, locale: 'de' | 'en') {
  if (!/^[0-9]{6}$/.test(code)) throw new Error('Invalid staff email delivery');
  const content =
    locale === 'de'
      ? {
          subject: 'Dein Anmeldecode',
          text: `Dein Anmeldecode: ${code}. Er ist 10 Minuten gültig und nur einmal nutzbar. Hast du ihn nicht angefordert, ignoriere diese E-Mail.`,
          html: `<p>Dein Anmeldecode: <strong>${code}</strong></p><p>Er ist 10 Minuten gültig und nur einmal nutzbar. Hast du ihn nicht angefordert, ignoriere diese E-Mail.</p>`,
        }
      : {
          subject: 'Your sign-in code',
          text: `Your sign-in code: ${code}. It is valid for 10 minutes and works once. If you did not request it, ignore this email.`,
          html: `<p>Your sign-in code: <strong>${code}</strong></p><p>It is valid for 10 minutes and works once. If you did not request it, ignore this email.</p>`,
        };
  const notice =
    locale === 'de'
      ? 'Hast du ihn nicht angefordert, ignoriere diese E-Mail.'
      : 'If you did not request it, ignore this email.';
  return renderMailLayout({
    ...content,
    html: content.html.replace(' ' + notice, ''),
    locale,
    notice,
  });
}

export function createStaffEmailCodeTask(deps: {
  repository: StaffEmailDeliveryRepository;
  mail: DeploymentMailProvider;
  openDelivery(email: string, challengeId: string, sealedCode: string): string;
  now?: () => Date;
}) {
  const now = deps.now ?? (() => new Date());
  return async (payload: unknown) => {
    // Separate deployment task: never accept a tenant JobEnvelope or mail variables.
    if (
      !payload ||
      typeof payload !== 'object' ||
      Array.isArray(payload) ||
      Object.keys(payload).length !== 1 ||
      !('outboxId' in payload) ||
      typeof payload.outboxId !== 'string' ||
      !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(payload.outboxId)
    )
      return;
    try {
      await deps.repository.transact(payload.outboxId, async (tx) => {
        const row = tx.row;
        if (!row) return;
        if (!(await tx.current(now())) || row.attempts >= 5) {
          await tx.remove();
          return;
        }
        if (+row.availableAt > +now()) return;
        let failed = false;
        try {
          // Decrypted code exists only in this transient transport message.
          await deps.mail.send({
            to: row.recipient,
            idempotencyKey: row.idempotencyKey,
            ...renderStaffEmailCode(
              deps.openDelivery(row.recipient, row.challengeId, row.sealedCode),
              row.locale,
            ),
          });
        } catch {
          failed = true; // Never persist/throw SMTP errors: they may contain the message.
        }
        const attempts = row.attempts + 1;
        const retryAt = mailRetryAt(now(), attempts);
        if (!failed || attempts >= 5 || +retryAt >= +row.expiresAt)
          await tx.remove();
        else await tx.retry(attempts, retryAt);
      });
    } catch {
      // Graphile handles infrastructure retries, without raw DB/transport error payloads.
      throw new Error('Staff email delivery unavailable');
    }
  };
}

export function createStaffEmailCodeCleanupTask(deps: {
  db: Pick<Database, 'transaction'>;
  now?: () => Date;
}) {
  return async () => {
    try {
      // Existing bounded SKIP LOCKED maintenance; frequent cron drains larger backlogs.
      await cleanupStaffEmailCodes(deps.db, (deps.now ?? (() => new Date()))());
    } catch {
      throw new Error('Staff email cleanup unavailable');
    }
  };
}
