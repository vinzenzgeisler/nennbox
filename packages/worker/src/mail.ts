import { withLegalLinks } from './mail-legal-links.js';
import {
  invitationMailContract,
  invitationMailCopy,
  invitationMailValues,
} from './invitation-mail.js';
import { sourceMailReplyAddress, ticketReplyAddress } from '@nennbox/core';
import { renderMailLayout, type MailBranding } from './mail-layout.js';
import { deriveTeamInvitationToken } from '@nennbox/adapter-postgres';
import {
  defaultParticipantNotificationSettings,
  participantNotificationKeys,
  participantNotificationHtml,
  participantNotificationVariables,
  organizationId,
  resolveCanonicalOrigin,
} from '@nennbox/core';
import type { CanonicalOrigin } from '@nennbox/core';
import type {
  JobContext,
  MailProvider,
  MailAttachment,
  ObjectStorageProvider,
  MailAttachmentReference,
} from '@nennbox/core';
import { JobEnvelope, MESSAGE_ATTACHMENT_LIMITS } from '@nennbox/contracts';
import { createJobContext } from './index.js';
import { mailRetryAt } from './mail-retry.js';
import { withParticipantAccess } from './participant-access-mail.js';
import {
  participantMemoryLink,
  participantMemoryMailContracts,
  participantMemoryMailCopy,
} from './participant-memory-mail.js';

export const mailTemplateContracts = {
  ...participantMemoryMailContracts,
  'team-invitation': invitationMailContract,
  verification: ['recipientName', 'verificationUrl'],
  'registration-resume': ['recipientName', 'resumeUrl'],
  'entry-received': [
    'recipientName',
    'eventName',
    'paymentSummary',
    'portalUrl',
  ],
  'payment-received': [
    'recipientName',
    'eventName',
    'amount',
    'paymentReference',
    'portalUrl',
  ],
  accepted: participantNotificationVariables,
  refund: participantNotificationVariables,
  'document-rejected': participantNotificationVariables,
  'waitlist-promoted': participantNotificationVariables,
  'payment-reminder-1': participantNotificationVariables,
  'payment-reminder-2': participantNotificationVariables,
  'payment-methods-changed': participantNotificationVariables,
  rejected: participantNotificationVariables,
  'status-change': [
    'recipientName',
    'eventName',
    'statusKey',
    'statusLabelDe',
    'statusLabelEn',
    'driverNote',
    'portalUrl',
  ],
  'message-campaign': ['subject', 'body'],
  'support-request': ['subject', 'body', 'replyTo'],
  'ticket-message': ['subject', 'body', 'ticketId', 'portalUrl'],
  'passenger-link': ['recipientName', 'driverName', 'eventName', 'linkUrl'],
  'driver-portal-link': ['recipientName', 'eventName', 'linkUrl'],
  'driver-portal-stepup': ['recipientName', 'eventName', 'code'],
  'driver-portal-email-change': ['recipientName', 'eventName', 'code'],
  'driver-portal-email-changed': ['recipientName', 'eventName'],
  'driver-portal-challenge-lock': ['recipientName', 'eventName', 'portalUrl'],
  'change-request-decided': [
    'recipientName',
    'eventName',
    'decision',
    'fieldLabel',
    'oldValue',
    'newValue',
    'reason',
    'portalUrl',
  ],
} as const;
export type MailTemplateKey = keyof typeof mailTemplateContracts;
export type MailLocale = 'de' | 'en';
export interface MailTemplate {
  readonly enabled?: boolean;
  readonly subject: string;
  readonly text: string;
  readonly html: string;
}
const defaultCopy = {
  ...participantMemoryMailCopy,
  'team-invitation': invitationMailCopy,
  verification: {
    de: {
      subject: 'Bitte bestätige deine E-Mail-Adresse',
      text: 'Hallo {{recipientName}}, bestätige deine E-Mail-Adresse: {{verificationUrl}}',
      html: '<p>Hallo {{recipientName}},</p><p><a href="{{verificationUrl}}">E-Mail-Adresse bestätigen</a></p>',
    },
    en: {
      subject: 'Verify your email address',
      text: 'Hello {{recipientName}}, verify your email address: {{verificationUrl}}',
      html: '<p>Hello {{recipientName}},</p><p><a href="{{verificationUrl}}">Verify your email address</a></p>',
    },
  },
  'registration-resume': {
    de: {
      subject: 'Setze deine Nennung fort',
      text: 'Hallo {{recipientName}}, hier kannst du deine Nennung sicher fortsetzen: {{resumeUrl}}',
      html: '<p>Hallo {{recipientName}},</p><p><a href="{{resumeUrl}}">Nennung fortsetzen</a></p><p>Der Link ist zeitlich begrenzt und funktioniert nur einmal.</p>',
    },
    en: {
      subject: 'Continue your registration',
      text: 'Hello {{recipientName}}, continue your registration securely: {{resumeUrl}}',
      html: '<p>Hello {{recipientName}},</p><p><a href="{{resumeUrl}}">Continue registration</a></p><p>This link expires and can only be used once.</p>',
    },
  },
  'entry-received': {
    de: {
      subject: 'Nennung eingegangen: {{eventName}}',
      text: 'Hallo {{recipientName}}, deine Nennung für {{eventName}} ist eingegangen. {{paymentSummary}} Direkt zu deiner Nennung, um sie anzusehen und zu bezahlen: {{portalUrl}} Der Link ist nur für dich gedacht, bitte leite ihn nicht weiter.',
      html: '<p>Hallo {{recipientName}}, deine Nennung für {{eventName}} ist eingegangen.</p><p>{{paymentSummary}}</p><p><a href="{{portalUrl}}">Direkt zu deiner Nennung</a></p><p>Dort siehst du deine Nennung und bezahlst. Der Link ist nur für dich gedacht, bitte leite ihn nicht weiter.</p>',
    },
    en: {
      subject: 'Entry received: {{eventName}}',
      text: 'Hello {{recipientName}}, your entry for {{eventName}} was received. {{paymentSummary}} Go straight to your entry to view it and pay: {{portalUrl}} The link is meant for you only, please do not forward it.',
      html: '<p>Hello {{recipientName}}, your entry for {{eventName}} was received.</p><p>{{paymentSummary}}</p><p><a href="{{portalUrl}}">Go straight to your entry</a></p><p>There you view your entry and pay. The link is meant for you only, please do not forward it.</p>',
    },
  },
  'payment-received': {
    de: {
      subject: 'Zahlung eingegangen: {{eventName}}',
      text: 'Hallo {{recipientName}}, deine Zahlung von {{amount}} für {{eventName}} ist eingegangen (Verwendungszweck {{paymentReference}}). Vielen Dank! Direkt zu deiner Nennung: {{portalUrl}} Der Link ist nur für dich gedacht, bitte leite ihn nicht weiter.',
      html: '<p>Hallo {{recipientName}}, deine Zahlung von {{amount}} für {{eventName}} ist eingegangen (Verwendungszweck {{paymentReference}}). Vielen Dank!</p><p><a href="{{portalUrl}}">Direkt zu deiner Nennung</a></p><p>Der Link ist nur für dich gedacht, bitte leite ihn nicht weiter.</p>',
    },
    en: {
      subject: 'Payment received: {{eventName}}',
      text: 'Hello {{recipientName}}, we received your payment of {{amount}} for {{eventName}} (reference {{paymentReference}}). Thank you! Go straight to your entry: {{portalUrl}} The link is meant for you only, please do not forward it.',
      html: '<p>Hello {{recipientName}}, we received your payment of {{amount}} for {{eventName}} (reference {{paymentReference}}). Thank you!</p><p><a href="{{portalUrl}}">Go straight to your entry</a></p><p>The link is meant for you only, please do not forward it.</p>',
    },
  },
  accepted: {
    de: {
      subject: 'Deine Nennung ist zugelassen: {{eventName}}',
      text: 'Hallo {{recipientName}}, deine Nennung für {{eventName}} ist zugelassen.',
      html: '<p>Hallo {{recipientName}}, deine Nennung für {{eventName}} ist zugelassen.</p>',
    },
    en: {
      subject: 'Entry accepted: {{eventName}}',
      text: 'Hello {{recipientName}}, your entry for {{eventName}} was accepted.',
      html: '<p>Hello {{recipientName}}, your entry for {{eventName}} was accepted.</p>',
    },
  },
  'status-change': {
    de: {
      subject: 'Neuer Nennungsstatus: {{eventName}}',
      text: 'Hallo {{recipientName}}, der Status deiner Nennung für {{eventName}} ist jetzt {{statusLabelDe}} ({{statusKey}}). {{driverNote}}\n\nZu deiner Nennung: {{portalUrl}}',
      html: '<p>Hallo {{recipientName}},</p><p>Der Status deiner Nennung für {{eventName}} ist jetzt {{statusLabelDe}} (<code>{{statusKey}}</code>).</p><p>{{driverNote}}</p><p><a href="{{portalUrl}}">Zu deiner Nennung</a></p>',
    },
    en: {
      subject: 'Entry status updated: {{eventName}}',
      text: 'Hello {{recipientName}}, your entry status for {{eventName}} is now {{statusLabelEn}} ({{statusKey}}). {{driverNote}}\n\nGo to your entry: {{portalUrl}}',
      html: '<p>Hello {{recipientName}},</p><p>Your entry status for {{eventName}} is now {{statusLabelEn}} (<code>{{statusKey}}</code>).</p><p>{{driverNote}}</p><p><a href="{{portalUrl}}">Go to your entry</a></p>',
    },
  },
  'ticket-message': {
    de: {
      subject: '{{subject}}',
      text: '{{body}}\n\nZu deiner Nennung: {{portalUrl}}',
      html: '<p>{{body}}</p><p><a href="{{portalUrl}}">Zu deiner Nennung</a></p>',
    },
    en: {
      subject: '{{subject}}',
      text: '{{body}}\n\nGo to your entry: {{portalUrl}}',
      html: '<p>{{body}}</p><p><a href="{{portalUrl}}">Go to your entry</a></p>',
    },
  },
  'message-campaign': {
    de: { subject: '{{subject}}', text: '{{body}}', html: '<p>{{body}}</p>' },
    en: { subject: '{{subject}}', text: '{{body}}', html: '<p>{{body}}</p>' },
  },
  'support-request': {
    de: { subject: '{{subject}}', text: '{{body}}', html: '<p>{{body}}</p>' },
    en: { subject: '{{subject}}', text: '{{body}}', html: '<p>{{body}}</p>' },
  },
  'passenger-link': {
    de: {
      subject: 'Deine Daten als Beifahrer: {{eventName}}',
      text: 'Hallo {{recipientName}}, {{driverName}} hat dich als Beifahrer für {{eventName}} gemeldet. Bitte ergänze deine Daten und Einwilligungen über deinen persönlichen Link: {{linkUrl}} Der Link ist zeitlich begrenzt und funktioniert nur einmal.',
      html: '<p>Hallo {{recipientName}},</p><p>{{driverName}} hat dich als Beifahrer für {{eventName}} gemeldet. Bitte ergänze deine Daten und Einwilligungen:</p><p><a href="{{linkUrl}}">Daten ergänzen</a></p><p>Der Link ist zeitlich begrenzt und funktioniert nur einmal.</p>',
    },
    en: {
      subject: 'Your details as co-driver: {{eventName}}',
      text: 'Hello {{recipientName}}, {{driverName}} named you as co-driver for {{eventName}}. Please complete your details and consents with your personal link: {{linkUrl}} The link expires and can only be used once.',
      html: '<p>Hello {{recipientName}},</p><p>{{driverName}} named you as co-driver for {{eventName}}. Please complete your details and consents:</p><p><a href="{{linkUrl}}">Complete details</a></p><p>The link expires and can only be used once.</p>',
    },
  },
  'driver-portal-link': {
    de: {
      subject: 'Deine Nennung: {{eventName}}',
      text: 'Hallo {{recipientName}}, dein persönlicher Link zu deiner Nennung: {{linkUrl}} Der Link gilt 30 Tage und funktioniert auf all deinen Geräten. Du musst nichts weiter tun, wenn du ihn nicht angefordert hast.',
      html: '<p>Hallo {{recipientName}},</p><p><a href="{{linkUrl}}">Meine Nennung öffnen</a></p><p>Der Link gilt 30 Tage und funktioniert auf all deinen Geräten. Du musst nichts weiter tun, wenn du ihn nicht angefordert hast.</p>',
    },
    en: {
      subject: 'Your entry: {{eventName}}',
      text: 'Hello {{recipientName}}, your personal entry link: {{linkUrl}} The link is valid for 30 days and works on all your devices. If you did not request it, you can simply ignore this message.',
      html: '<p>Hello {{recipientName}},</p><p><a href="{{linkUrl}}">Open my entry</a></p><p>The link is valid for 30 days and works on all your devices. If you did not request it, you can simply ignore this message.</p>',
    },
  },
  'driver-portal-email-change': {
    de: {
      subject: 'Neue E-Mail-Adresse bestätigen: {{eventName}}',
      text: 'Hallo {{recipientName}}, bestätige deine neue E-Mail-Adresse für {{eventName}} mit diesem Code: {{code}}. Der Code gilt 10 Minuten. Wenn du das nicht angefordert hast, ignoriere diese Nachricht.',
      html: '<p>Hallo {{recipientName}},</p><p>bestätige deine neue E-Mail-Adresse für {{eventName}}:</p><p><strong>{{code}}</strong></p><p>Der Code gilt 10 Minuten. Wenn du das nicht angefordert hast, ignoriere diese Nachricht.</p>',
    },
    en: {
      subject: 'Confirm your new email address: {{eventName}}',
      text: 'Hello {{recipientName}}, confirm your new email address for {{eventName}} with this code: {{code}}. It expires in 10 minutes. Ignore this message if you did not request it.',
      html: '<p>Hello {{recipientName}},</p><p>confirm your new email address for {{eventName}}:</p><p><strong>{{code}}</strong></p><p>It expires in 10 minutes. Ignore this message if you did not request it.</p>',
    },
  },
  'driver-portal-email-changed': {
    de: {
      subject: 'E-Mail-Adresse geändert: {{eventName}}',
      text: 'Hallo {{recipientName}}, die Kontaktadresse deiner Nennung für {{eventName}} wurde geändert. Alle bisherigen Links und Sitzungen sind ungültig. Wenn du das nicht warst, kontaktiere bitte den Veranstalter.',
      html: '<p>Hallo {{recipientName}},</p><p>die Kontaktadresse deiner Nennung für {{eventName}} wurde geändert. Alle bisherigen Links und Sitzungen sind ungültig.</p><p>Wenn du das nicht warst, kontaktiere bitte den Veranstalter.</p>',
    },
    en: {
      subject: 'Email address changed: {{eventName}}',
      text: 'Hello {{recipientName}}, the contact address for your entry for {{eventName}} was changed. All previous links and sessions are now invalid. If this was not you, please contact the organizer.',
      html: '<p>Hello {{recipientName}},</p><p>The contact address for your entry for {{eventName}} was changed. All previous links and sessions are now invalid.</p><p>If this was not you, please contact the organizer.</p>',
    },
  },
  'driver-portal-stepup': {
    de: {
      subject: 'Dein Bestätigungscode: {{eventName}}',
      text: 'Hallo {{recipientName}}, dein Bestätigungscode für sensible Änderungen an deiner Nennung für {{eventName}} lautet: {{code}} Der Code gilt 10 Minuten und kann nur einmal verwendet werden.',
      html: '<p>Hallo {{recipientName}},</p><p>dein Bestätigungscode für sensible Änderungen an deiner Nennung für {{eventName}} lautet:</p><p><strong>{{code}}</strong></p><p>Der Code gilt 10 Minuten und kann nur einmal verwendet werden.</p>',
    },
    en: {
      subject: 'Your confirmation code: {{eventName}}',
      text: 'Hello {{recipientName}}, your confirmation code for sensitive changes to your entry for {{eventName}} is: {{code}} The code is valid for 10 minutes and can only be used once.',
      html: '<p>Hello {{recipientName}},</p><p>your confirmation code for sensitive changes to your entry for {{eventName}} is:</p><p><strong>{{code}}</strong></p><p>The code is valid for 10 minutes and can only be used once.</p>',
    },
  },
  'driver-portal-challenge-lock': {
    de: {
      subject:
        'Mehrere falsche Sicherheitsabfragen zu deiner Nennung: {{eventName}}',
      text: 'Hallo {{recipientName}}, es gab mehrere falsche Antworten auf die Sicherheitsabfrage zu deiner Nennung für {{eventName}}. Die Abfrage ist jetzt gesperrt; deine geschützten Angaben bleiben nur mit einem Code aus dieser Mailbox erreichbar. Wenn du das nicht warst, melde dich beim Veranstalter oder öffne deine Nennung und nutze „Überall abmelden“: {{portalUrl}} Du musst nichts weiter tun, wenn du es selbst warst.',
      html: '<p>Hallo {{recipientName}},</p><p>es gab mehrere falsche Antworten auf die Sicherheitsabfrage zu deiner Nennung für {{eventName}}. Die Abfrage ist jetzt gesperrt; deine geschützten Angaben bleiben nur mit einem Code aus dieser Mailbox erreichbar.</p><p>Wenn du das nicht warst, melde dich beim Veranstalter oder öffne deine Nennung und nutze „Überall abmelden“:</p><p><a href="{{portalUrl}}">Meine Nennung öffnen</a></p><p>Du musst nichts weiter tun, wenn du es selbst warst.</p>',
    },
    en: {
      subject: 'Several wrong security answers for your entry: {{eventName}}',
      text: 'Hello {{recipientName}}, the security question for your entry for {{eventName}} was answered wrongly several times. The question is now locked; your protected details stay reachable only with a code from this mailbox. If this was not you, contact the organizer or open your entry and use “Sign out everywhere”: {{portalUrl}} You do not need to do anything if it was you.',
      html: '<p>Hello {{recipientName}},</p><p>the security question for your entry for {{eventName}} was answered wrongly several times. The question is now locked; your protected details stay reachable only with a code from this mailbox.</p><p>If this was not you, contact the organizer or open your entry and use “Sign out everywhere”:</p><p><a href="{{portalUrl}}">Open my entry</a></p><p>You do not need to do anything if it was you.</p>',
    },
  },
  'change-request-decided': {
    de: {
      subject: 'Deine Änderung wurde {{decision}}: {{eventName}}',
      text: 'Hallo {{recipientName}}, deine Änderung bei {{eventName}} wurde {{decision}}. {{fieldLabel}}: {{oldValue}} → {{newValue}}. {{reason}}',
      html: '<p>Hallo {{recipientName}},</p><p>deine Änderung bei {{eventName}} wurde <strong>{{decision}}</strong>.</p><p>{{fieldLabel}}: {{oldValue}} → {{newValue}}</p><p>{{reason}}</p>',
    },
    en: {
      subject: 'Your change was {{decision}}: {{eventName}}',
      text: 'Hello {{recipientName}}, your change for {{eventName}} was {{decision}}. {{fieldLabel}}: {{oldValue}} → {{newValue}}. {{reason}}',
      html: '<p>Hello {{recipientName}},</p><p>Your change for {{eventName}} was <strong>{{decision}}</strong>.</p><p>{{fieldLabel}}: {{oldValue}} → {{newValue}}</p><p>{{reason}}</p>',
    },
  },
  rejected: {
    de: {
      subject: 'Nennung abgelehnt: {{eventName}}',
      text: 'Hallo {{recipientName}}, deine Nennung für {{eventName}} wurde abgelehnt.',
      html: '<p>Hallo {{recipientName}}, deine Nennung für {{eventName}} wurde abgelehnt.</p>',
    },
    en: {
      subject: 'Entry declined: {{eventName}}',
      text: 'Hello {{recipientName}}, your entry for {{eventName}} was declined.',
      html: '<p>Hello {{recipientName}}, your entry for {{eventName}} was declined.</p>',
    },
  },
};
export function renderMailTemplate(
  template: MailTemplate,
  key: MailTemplateKey,
  values: Record<string, string>,
  options: { branding?: MailBranding; locale?: MailLocale } = {},
): MailTemplate {
  if (key === 'team-invitation')
    values = invitationMailValues(
      values,
      options.locale ?? 'de',
      options.branding?.name,
    );
  const allowed = new Set<string>(mailTemplateContracts[key]);
  if ((participantNotificationKeys as readonly string[]).includes(key)) {
    values = {
      portalUrl: '',
      eventName: '',
      recipientName: '',
      reason: '',
      amount: '',
      dueDate: '',
      paymentReference: '',
      paymentInfo: '',
      ...values,
    };
    for (const name of participantNotificationVariables) allowed.add(name);
  }
  for (const part of [template.subject, template.text, template.html]) {
    for (const match of part.matchAll(/{{\s*([^{}]+?)\s*}}/g))
      if (!allowed.has(match[1]!))
        throw new Error('Unknown mail template placeholder');
  }
  const required = new Set(
    [
      ...`${template.subject} ${template.text} ${template.html}`.matchAll(
        /{{\s*([^{}]+?)\s*}}/g,
      ),
    ].map((match) => match[1]!),
  );
  for (const name of required)
    if (!(name in values)) throw new Error('Missing mail template placeholder');
  const replace = (input: string, escape: boolean) =>
    input.replace(/{{\s*([^{}]+?)\s*}}/g, (_m, name: string) => {
      if (!allowed.has(name))
        throw new Error('Unknown mail template placeholder');
      const value = values[name];
      if (value === undefined)
        throw new Error('Missing mail template placeholder');
      return escape
        ? value.replace(
            /[&<>"']/g,
            (c) =>
              ({
                '&': '&amp;',
                '<': '&lt;',
                '>': '&gt;',
                '"': '&quot;',
                "'": '&#39;',
              })[c]!,
          )
        : value;
    });
  return renderMailLayout({
    ...options,
    facts: [
      [
        options.locale === 'en' ? 'Event' : 'Veranstaltung',
        values.eventName ?? '',
      ],
      [options.locale === 'en' ? 'Class' : 'Klasse', values.className ?? ''],
      [
        options.locale === 'en' ? 'Race number' : 'Startnummer',
        values.startNumber ?? '',
      ],
      [
        options.locale === 'en' ? 'Amount' : 'Betrag',
        ['payment-received', 'refund'].includes(key)
          ? (values.amount ?? '')
          : '',
      ],
    ],
    // A line break in a participant-controlled value would add a mail header.
    subject: replace(template.subject, false)
      .replace(/[\r\n\u2028\u2029]+/g, ' ')
      .trim(),
    text: replace(template.text, false),
    html:
      key === 'message-campaign' || /^payment-(reminder|methods)/.test(key)
        ? replace(template.html, true).replace(/\r?\n/g, '<br>')
        : replace(template.html, true),
  });
}
export function defaultMailTemplate(
  key: MailTemplateKey,
  locale: MailLocale,
): MailTemplate {
  if (
    key !== 'payment-received' &&
    (participantNotificationKeys as readonly string[]).includes(key)
  ) {
    const settings =
      defaultParticipantNotificationSettings()[
        key as (typeof participantNotificationKeys)[number]
      ][locale];
    return {
      subject: settings.subject,
      text: settings.text,
      html: participantNotificationHtml(settings.text),
    };
  }
  return defaultCopy[key as keyof typeof defaultCopy][locale];
}

export interface MailOutboxRecord {
  id: string;
  registrationGroupId?: string | null;
  organizationId: string;
  eventId: string | null;
  templateKey: MailTemplateKey;
  templateVersion: number;
  locale: MailLocale;
  recipient: string;
  idempotencyKey: string;
  variables: Record<string, string>;
  attachmentRefs?: readonly MailAttachmentReference[];
  status: 'pending' | 'sending' | 'sent' | 'failed';
  attempts: number;
  attachments?: readonly MailAttachment[];
}
export interface MailOutboxRepository {
  get(ctx: JobContext, id: string): Promise<MailOutboxRecord | null>;
  claim(ctx: JobContext, id: string): Promise<MailOutboxRecord | null>;
  template(
    ctx: JobContext,
    key: MailTemplateKey,
    version: number,
    locale: MailLocale,
  ): Promise<MailTemplate | null>;
  organizationMailConfig(
    ctx: JobContext,
  ): Promise<{ from: string; replyTo: string | null } | null>;
  branding?(
    ctx: JobContext,
    eventId: string | null,
  ): Promise<MailBranding & { logoObjectId?: string }>;
  finish(
    ctx: JobContext,
    id: string,
    result: {
      outcome: 'sent' | 'retry' | 'failed';
      attempts: number;
      availableAt?: Date;
      error?: string;
    },
  ): Promise<void>;
}
export async function processMailOutboxJob(input: {
  ctx: JobContext;
  outboxId: string;
  deps: {
    repository: MailOutboxRepository;
    mail: MailProvider;
    now?: () => Date;
    maxAttempts?: number;
  };
}): Promise<void> {
  const { ctx, deps } = input;
  const row = await deps.repository.get(ctx, input.outboxId);
  if (!row || row.organizationId !== ctx.organizationId) {
    console.warn('Mail outbox job references an unavailable tenant row', {
      outboxId: input.outboxId,
      organizationId: ctx.organizationId,
    });
    return;
  }
  if (row.status === 'sent' || row.status === 'failed') return;
  const claimed = await deps.repository.claim(ctx, row.id);
  if (!claimed) return;
  const attempts = claimed.attempts + 1;
  try {
    const [config, override] = await Promise.all([
      deps.repository.organizationMailConfig(ctx),
      deps.repository.template(
        ctx,
        claimed.templateKey,
        claimed.templateVersion,
        claimed.locale,
      ),
    ]);
    const template =
      override ?? defaultMailTemplate(claimed.templateKey, claimed.locale);
    if (template.enabled === false) {
      await deps.repository.finish(ctx, claimed.id, {
        outcome: 'sent',
        attempts,
      });
      return;
    }
    if (!config) throw new Error('Organization mail configuration unavailable');
    const supportReplyTo =
      claimed.templateKey === 'support-request'
        ? claimed.variables.replyTo
        : undefined;
    if (
      claimed.templateKey === 'support-request' &&
      (!supportReplyTo || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(supportReplyTo))
    )
      throw new Error('Support reply address unavailable');
    const branding = deps.repository.branding
      ? await deps.repository.branding(ctx, claimed.eventId)
      : undefined;
    const invitationBranding =
      branding && claimed.templateKey === 'team-invitation'
        ? {
            ...(branding.name ? { name: branding.name } : {}),
            ...(branding.color ? { color: branding.color } : {}),
            ...(branding.logoUrl ? { logoUrl: branding.logoUrl } : {}),
          }
        : branding;
    const rendered = renderMailTemplate(
      template,
      claimed.templateKey,
      claimed.variables,
      {
        locale: claimed.locale,
        ...(invitationBranding ? { branding: invitationBranding } : {}),
      },
    );
    await deps.mail.send({
      organizationId: ctx.organizationId,
      to: claimed.recipient,
      from: config.from,
      ...(config.replyTo ? { replyTo: config.replyTo } : {}),
      ...(supportReplyTo ? { replyTo: supportReplyTo } : {}),
      ...rendered,
      idempotencyKey: claimed.idempotencyKey,
      ...(claimed.attachments?.length
        ? { attachments: claimed.attachments }
        : {}),
    });
    await deps.repository.finish(ctx, claimed.id, {
      outcome: 'sent',
      attempts,
    });
  } catch (error) {
    const max = deps.maxAttempts ?? 5;
    const now = (deps.now ?? (() => new Date()))();
    const terminal = attempts >= max;
    await deps.repository.finish(ctx, claimed.id, {
      outcome: terminal ? 'failed' : 'retry',
      attempts,
      ...(!terminal ? { availableAt: mailRetryAt(now, attempts) } : {}),
      error:
        error instanceof Error
          ? error.message.slice(0, 500)
          : 'Mail delivery failed',
    });
    // The retry is persisted in Graphile in the same transaction as this status update.
  }
}

/** Graphile Worker task: only a validated envelope can create a tenant JobContext. */
export function createMailOutboxTask(deps: {
  deploymentMode: 'community' | 'cloud';
  communityOrganizationId?: string;
  getOrganization(id: string): Promise<{ status: string } | null>;
  repository: MailOutboxRepository;
  mail: MailProvider;
  canonicalOrigin: CanonicalOrigin;
  invitationTokenKey?: string;
  /** Signed reply addresses exist only for the organization served by the configured mailbox. */
  ticketReplies?: { key: string; domain: string; organizationId: string };
  storage?: ObjectStorageProvider;
}) {
  return async (payload: unknown, helpers: { job: { id: string } }) => {
    let envelope: ReturnType<typeof JobEnvelope.parse>;
    try {
      envelope = JobEnvelope.parse(payload);
    } catch {
      console.warn('Ignoring invalid mail outbox job envelope');
      return;
    }
    if (
      envelope.type !== 'mail.outbox' ||
      typeof envelope.payload !== 'object' ||
      envelope.payload === null ||
      !('outboxId' in envelope.payload) ||
      typeof envelope.payload.outboxId !== 'string'
    ) {
      console.warn('Ignoring invalid mail outbox job payload');
      return;
    }
    let ctx: JobContext;
    try {
      ctx = await createJobContext(envelope, {
        deploymentMode: deps.deploymentMode,
        ...(deps.communityOrganizationId
          ? { communityOrganizationId: deps.communityOrganizationId }
          : {}),
        getOrganization: deps.getOrganization,
        jobId: helpers.job.id,
      });
    } catch (error) {
      if (
        !(error instanceof Error) ||
        error.message !== 'Organization unavailable'
      )
        throw error;
      console.warn('Ignoring mail outbox job for unavailable organization', {
        organizationId: envelope.organizationId,
      });
      return;
    }
    const row = await deps.repository.get(ctx, envelope.payload.outboxId);
    if (!row || row.organizationId !== ctx.organizationId) {
      console.warn('Ignoring mail outbox job with unavailable row', {
        outboxId: envelope.payload.outboxId,
        organizationId: ctx.organizationId,
      });
      return;
    }
    const variables = { ...row.variables };
    if (row.templateKey === 'team-invitation') {
      const token = deriveTeamInvitationToken(
        deps.invitationTokenKey,
        variables.invitationNonce ?? '',
      );
      variables.linkUrl = `/invitation#token=${token}`;
    }
    const memoryLink = participantMemoryLink(
      row.templateKey,
      deps.invitationTokenKey,
      variables.accessNonce ?? '',
    );
    if (memoryLink) variables.linkUrl = memoryLink;
    const attachmentReferences = row.attachmentRefs ?? [];
    const expectsAttachments = attachmentReferences.length > 0;
    if (
      row.templateKey === 'message-campaign' &&
      expectsAttachments &&
      !deps.storage
    )
      throw new Error('Message attachment storage is unavailable');
    const attachments =
      row.templateKey === 'message-campaign' &&
      expectsAttachments &&
      deps.storage
        ? await loadMessageAttachments(
            deps.storage,
            ctx.organizationId,
            attachmentReferences,
          )
        : [];
    const linkVariable = {
      'team-invitation': 'linkUrl',
      'participant-memory-link': 'linkUrl',
      'participant-memory-delete': 'linkUrl',
      verification: 'verificationUrl',
      'registration-resume': 'resumeUrl',
      'passenger-link': 'linkUrl',
      'driver-portal-link': 'linkUrl',
      'change-request-decided': 'portalUrl',
      'entry-received': 'portalUrl',
      'payment-received': 'portalUrl',
      'status-change': 'portalUrl',
      'ticket-message': 'portalUrl',
      accepted: 'portalUrl',
      rejected: 'portalUrl',
      refund: 'portalUrl',
      'document-rejected': 'portalUrl',
      'waitlist-promoted': 'portalUrl',
      'payment-reminder-1': 'portalUrl',
      'payment-reminder-2': 'portalUrl',
      'payment-methods-changed': 'portalUrl',
      'driver-portal-challenge-lock': 'portalUrl',
    }[row.templateKey as string];
    withParticipantAccess(
      row.templateKey,
      deps.invitationTokenKey,
      variables,
      linkVariable,
    );
    if (linkVariable) {
      const variableName = linkVariable;
      const origin = await resolveCanonicalOrigin(deps.canonicalOrigin, ctx);
      if (!origin) throw new Error('Canonical origin is unavailable');
      const url = new URL(variables[variableName] ?? '/', origin);
      if (url.origin !== origin)
        throw new Error(
          'Verification URL must use the configured canonical origin',
        );
      variables[variableName] = url.href;
    }
    const branding = withLegalLinks(
      deps.repository.branding
        ? await deps.repository.branding(ctx, row.eventId)
        : undefined,
      row.templateKey === 'team-invitation'
        ? null
        : await resolveCanonicalOrigin(deps.canonicalOrigin, ctx),
    );
    if (branding?.logoObjectId && deps.storage) {
      try {
        const logo = await deps.storage.get(
          ctx.organizationId,
          branding.logoObjectId,
        );
        if (
          logo &&
          ['image/png', 'image/jpeg', 'image/webp'].includes(
            logo.ref.contentType,
          ) &&
          logo.body.byteLength <= 1024 * 1024
        ) {
          attachments.push({
            filename: 'club-logo',
            contentType: logo.ref.contentType,
            content: logo.body,
            contentId: 'club-logo@nennbox',
          });
          branding.logoUrl = 'cid:club-logo@nennbox';
        }
      } catch {
        // A decorative image must never prevent verification or access delivery.
      }
    }

    await processMailOutboxJob({
      ctx,
      outboxId: row.id,
      deps: {
        repository: {
          ...deps.repository,
          ...(branding ? { branding: async () => branding } : {}),
          get: async () => ({ ...row, variables, attachments }),
          claim: async () => {
            const claimed = await deps.repository.claim(ctx, row.id);
            return claimed ? { ...claimed, variables, attachments } : null;
          },
        },
        mail:
          (row.templateKey === 'ticket-message' || row.registrationGroupId) &&
          deps.ticketReplies?.organizationId === ctx.organizationId
            ? {
                ...deps.mail,
                send: (message) =>
                  deps.mail.send({
                    ...message,
                    replyTo:
                      row.templateKey === 'ticket-message'
                        ? ticketReplyAddress({
                            ...deps.ticketReplies!,
                            organizationId: ctx.organizationId,
                            ticketId: row.variables.ticketId ?? '',
                          })
                        : sourceMailReplyAddress({
                            ...deps.ticketReplies!,
                            organizationId: ctx.organizationId,
                            outboxId: row.id,
                          }),
                  }),
              }
            : deps.mail,
      },
    });
  };
}

async function loadMessageAttachments(
  storage: ObjectStorageProvider,
  tenantId: string,
  references: readonly MailAttachmentReference[],
): Promise<MailAttachment[]> {
  if (!references.length) return [];
  let refs: Array<{ objectId: string; filename: string }>;
  try {
    const parsed: unknown = references;
    if (
      !Array.isArray(parsed) ||
      !parsed.every(
        (item) =>
          typeof item === 'object' &&
          item !== null &&
          'objectId' in item &&
          typeof item.objectId === 'string' &&
          'filename' in item &&
          typeof item.filename === 'string',
      )
    )
      throw new Error('Invalid attachment references');
    if (parsed.length > MESSAGE_ATTACHMENT_LIMITS.maxCount)
      throw new Error('Too many message attachments');
    refs = parsed;
  } catch {
    throw new Error('Invalid message attachment references');
  }
  const attachments: MailAttachment[] = [];
  let totalBytes = 0;
  for (const ref of refs) {
    if (!/^[A-Za-z0-9][A-Za-z0-9 ._()-]*\.pdf$/i.test(ref.filename))
      throw new Error('Invalid message attachment filename');
    const object = await storage.get(organizationId(tenantId), ref.objectId);
    if (!object || object.ref.contentType !== 'application/pdf')
      throw new Error('Message attachment is unavailable');
    totalBytes += object.ref.size;
    if (totalBytes > MESSAGE_ATTACHMENT_LIMITS.maxBytes)
      throw new Error('Message attachments exceed the configured size limit');
    attachments.push({
      filename: ref.filename,
      contentType: object.ref.contentType,
      content: object.body,
    });
  }
  return attachments;
}
