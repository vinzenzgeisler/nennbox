import { resolveParticipantLocale } from '@nennbox/contracts';
import { sql } from 'drizzle-orm';
import type { Database } from '../database.js';
import { enqueueMailOutbox } from '../mail-outbox.js';
import { loadParticipantNotificationTemplate } from '../participant-notification-settings.js';
import { countActiveEntries } from '../entry-group-activity.js';
import { composePaymentInfo } from './payment-info.js';
import { formatMailAmount, loadInvoiceMailRecipient } from './payment-mail.js';
import {
  mintParticipantMailLink,
  participantLinkVariables,
} from '../participant-access-token.js';
import { loadActiveMethods, rowsOf } from './payments-area-common.js';
import { organizationPaymentRecipients } from '../schema/billing.js';
import { eq } from 'drizzle-orm';

export type ReminderSkip =
  | 'not_found'
  | 'not_open'
  | 'archived'
  | 'not_open_for_registration'
  | 'no_active_entries'
  | 'no_recipient'
  | 'template_disabled'
  | 'duplicate'
  | 'busy'
  | 'not_due';

export type ReminderOutcome =
  | { status: 'queued'; reminderId: string; level: number }
  | { status: 'skipped'; reason: ReminderSkip };

export interface ReminderInput {
  invoiceId: string;
  level: 1 | 2;
  mode: 'manual' | 'automatic';
  actor: string;
  /** Canonical origin for the pay link; without it no link is mailed. */
  origin: string | null;
  providerConfigured: boolean;
}

const dateFormat = (value: Date, locale: import('@nennbox/contracts').ParticipantLocale) =>
  new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'de-DE', {
    dateStyle: 'medium',
    timeZone: 'Europe/Berlin',
  }).format(value);

/**
 * Queues one reminder mail and its history row in one transaction under the invoice lock.
 * An automatic reminder exists once per invoice and level (unique index and outbox key), so a
 * retried or concurrent run cannot send twice. Archived events, drafts, withdrawn groups,
 * paid or cancelled invoices and erased contact data never receive a reminder.
 */
export async function sendPaymentReminder(
  db: Database,
  organizationId: string,
  input: ReminderInput,
): Promise<ReminderOutcome> {
  return db.transaction(async (tx) => {
    const locked = rowsOf<{ id: string }>(
      await tx.execute(
        sql`select id from invoice where organization_id = ${organizationId} and id = ${input.invoiceId} for update skip locked`,
      ),
    );
    if (!locked.length) {
      const exists = rowsOf(
        await tx.execute(
          sql`select 1 from invoice where organization_id = ${organizationId} and id = ${input.invoiceId}`,
        ),
      );
      return {
        status: 'skipped',
        reason: exists.length ? 'busy' : 'not_found',
      };
    }
    const [state] = rowsOf<{
      status: string;
      total_cents: number;
      net: number;
      event_id: string;
      event_status: string;
      group_id: string;
      due_at: Date | null;
      person_deleted: boolean;
    }>(
      await tx.execute(sql`select i.status, i.total_cents, i.event_id, i.registration_group_id as group_id, i.due_at,
          ev.status as event_status, (p.deleted_at is not null) as person_deleted,
          coalesce((select sum(x.amount_cents) from invoice_payment x where x.organization_id = i.organization_id and x.invoice_id = i.id), 0)::int as net
        from invoice i
        join event ev on ev.organization_id = i.organization_id and ev.id = i.event_id
        join registration_group g on g.organization_id = i.organization_id and g.id = i.registration_group_id
        join person p on p.organization_id = g.organization_id and p.id = g.person_id
        where i.organization_id = ${organizationId} and i.id = ${input.invoiceId}`),
    );
    if (!state) return { status: 'skipped', reason: 'not_found' };
    if (input.mode === 'automatic') {
      // Fence: the schedule is judged again under the lock, not from the candidate list.
      const [due] = await findDueReminders(
        tx as unknown as Database,
        organizationId,
        {
          invoiceId: input.invoiceId,
          limit: 1,
        },
      );
      if (!due || due.level !== input.level)
        return { status: 'skipped', reason: 'not_due' };
    }
    if (state.event_status === 'archived')
      return { status: 'skipped', reason: 'archived' };
    if (state.event_status === 'draft')
      return { status: 'skipped', reason: 'not_open_for_registration' };
    if (
      !['open', 'partially_paid'].includes(state.status) ||
      state.total_cents <= state.net
    )
      return { status: 'skipped', reason: 'not_open' };
    if (state.person_deleted)
      return { status: 'skipped', reason: 'no_recipient' };
    if ((await countActiveEntries(tx, organizationId, state.group_id)) === 0)
      return { status: 'skipped', reason: 'no_active_entries' };
    const recipient = await loadInvoiceMailRecipient(
      tx,
      organizationId,
      input.invoiceId,
    );
    if (!recipient?.email) return { status: 'skipped', reason: 'no_recipient' };
    const locale = resolveParticipantLocale(recipient.locale);
    const templateKey = `payment-reminder-${input.level}` as const;
    if (
      !(
        await loadParticipantNotificationTemplate(
          tx,
          organizationId,
          templateKey,
          locale,
        )
      ).enabled
    )
      return { status: 'skipped', reason: 'template_disabled' };
    const [reminder] = rowsOf<{ id: string }>(
      await tx.execute(sql`insert into invoice_reminder (organization_id, invoice_id, level, mode, actor)
        values (${organizationId}, ${input.invoiceId}, ${input.level}, ${input.mode}, ${input.actor})
        on conflict (organization_id, invoice_id, level) where mode = 'automatic' do nothing returning id`),
    );
    if (!reminder) return { status: 'skipped', reason: 'duplicate' };
    const methods = await loadActiveMethods(
      tx,
      organizationId,
      state.event_id,
      input.providerConfigured,
    );
    const [recipientAccount] = await tx
      .select()
      .from(organizationPaymentRecipients)
      .where(eq(organizationPaymentRecipients.organizationId, organizationId));
    const payLink =
      methods.online && input.origin
        ? new URL(
            `/events/${encodeURIComponent(recipient.eventSlug)}/my-entry`,
            input.origin,
          ).href
        : null;
    const outboxId = await enqueueMailOutbox(
      db,
      organizationId,
      {
        eventId: recipient.eventId,
        registrationGroupId: recipient.groupId,
        templateKey,
        templateVersion: 1,
        locale,
        recipient: recipient.email,
        idempotencyKey:
          input.mode === 'automatic'
            ? `payment-reminder:${input.invoiceId}:${input.level}`
            : `payment-reminder:${input.invoiceId}:${input.level}:${reminder.id}`,
        variables: {
          recipientName: recipient.recipientName,
          eventName: recipient.eventName,
          amount: formatMailAmount(
            state.total_cents - state.net,
            recipient.currency,
            locale,
          ),
          paymentReference: recipient.paymentReference,
          dueDate: state.due_at
            ? dateFormat(new Date(state.due_at), locale)
            : '',
          paymentInfo: composePaymentInfo({
            locale,
            methods,
            recipient: recipientAccount
              ? {
                  accountName: recipientAccount.accountName,
                  iban: recipientAccount.iban,
                  bic: recipientAccount.bic,
                }
              : null,
            reference: recipient.paymentReference,
            payLink,
          }),
          ...participantLinkVariables(
            await mintParticipantMailLink(tx, {
              organizationId,
              eventId: recipient.eventId,
              registrationGroupId: recipient.groupId,
              recipient: recipient.email,
            }),
            'portalUrl',
            '',
          ),
        },
      },
      tx,
    );
    await tx.execute(
      sql`update invoice_reminder set outbox_id = ${outboxId} where id = ${reminder.id}`,
    );
    return { status: 'queued', reminderId: reminder.id, level: input.level };
  });
}

export interface ReminderCandidate {
  invoiceId: string;
  level: 1 | 2;
}

/**
 * Invoices whose next automatic reminder is due: the event switched automatic reminders on
 * (a settings row exists; the default is off), the invoice is unpaid and has a due date, and
 * "first" / "second" days after it have passed. The level follows the highest level sent so far,
 * manual reminders included, with at least a day between two reminders.
 */
export async function findDueReminders(
  db: Pick<Database, 'execute'>,
  organizationId: string,
  options: { limit?: number; invoiceId?: string } = {},
): Promise<ReminderCandidate[]> {
  const rows = rowsOf<{ id: string; next_level: number }>(
    await db.execute(sql`select i.id, (coalesce(r.max_level, 0) + 1) as next_level
      from invoice i
      join event ev on ev.organization_id = i.organization_id and ev.id = i.event_id and ev.status in ('open','closed','completed')
      join event_payment_settings s on s.organization_id = i.organization_id and s.event_id = i.event_id and s.reminders_automatic
      left join lateral (select max(level) as max_level, max(created_at) as last_at from invoice_reminder x
        where x.organization_id = i.organization_id and x.invoice_id = i.id) r on true
      where i.organization_id = ${organizationId}
        ${options.invoiceId ? sql`and i.id = ${options.invoiceId}` : sql``}
        and i.status in ('open','partially_paid') and i.due_at is not null
        and i.total_cents > coalesce((select sum(x.amount_cents) from invoice_payment x where x.organization_id = i.organization_id and x.invoice_id = i.id), 0)
        and coalesce(r.max_level, 0) < s.reminder_levels
        and (r.last_at is null or r.last_at < now() - interval '1 day')
        and i.due_at + make_interval(days => case when coalesce(r.max_level, 0) = 0 then s.reminder_first_days else s.reminder_second_days end) <= now()
      order by i.due_at, i.id
      limit ${options.limit ?? 100}`),
  );
  return rows.map((row) => ({
    invoiceId: row.id,
    level: row.next_level === 1 ? 1 : 2,
  }));
}

/**
 * One run for one tenant. Each invoice is re-checked under its own lock (fence), so a candidate
 * paid, withdrawn or reminded in the meantime is skipped.
 */
export async function runAutomaticReminders(
  db: Database,
  organizationId: string,
  options: {
    origin: string | null;
    providerConfigured: boolean;
    limit?: number;
  },
): Promise<{ queued: number; skipped: number }> {
  let queued = 0;
  let skipped = 0;
  for (const candidate of await findDueReminders(db, organizationId, {
    ...(options.limit ? { limit: options.limit } : {}),
  })) {
    const result = await sendPaymentReminder(db, organizationId, {
      invoiceId: candidate.invoiceId,
      level: candidate.level,
      mode: 'automatic',
      actor: 'system:payment-reminder',
      origin: options.origin,
      providerConfigured: options.providerConfigured,
    });
    if (result.status === 'queued') queued += 1;
    else skipped += 1;
  }
  return { queued, skipped };
}
