import type {
  ParticipantNotificationSettings,
  ParticipantNotificationKey,
} from '@nennbox/contracts';
import type { RequestContext } from './context.js';
export {
  participantNotificationKeys,
  participantNotificationVariables,
  ParticipantNotificationSettingsSchema,
} from '@nennbox/contracts';
export type {
  ParticipantNotificationSettings,
  ParticipantNotificationKey,
  ParticipantNotificationTemplate,
} from '@nennbox/contracts';

const messages: Record<
  ParticipantNotificationKey,
  [string, string, string, string]
> = {
  accepted: [
    'Deine Nennung ist zugelassen',
    'deine Nennung ist zugelassen.',
    'Entry accepted',
    'your entry has been accepted.',
  ],
  rejected: [
    'Nennung abgelehnt',
    'deine Nennung wurde abgelehnt.',
    'Entry rejected',
    'your entry has been rejected.',
  ],
  'payment-received': [
    'Zahlung eingegangen',
    'deine Zahlung über {{amount}} ist eingegangen. Vielen Dank!',
    'Payment received',
    'we received your payment of {{amount}}. Thank you!',
  ],
  refund: [
    'Rückerstattung',
    'eine Rückerstattung über {{amount}} wurde erfasst.',
    'Refund',
    'a refund of {{amount}} has been recorded.',
  ],
  'document-rejected': [
    'Unterlage abgelehnt',
    'eine Unterlage wurde abgelehnt. Bitte lade sie erneut hoch. Grund: {{reason}}',
    'Document rejected',
    'a document has been rejected. Please upload it again. Reason: {{reason}}',
  ],
  'waitlist-promoted': [
    'Platz von der Warteliste angeboten',
    'für deine Nennung ist ein Platz frei geworden. Bitte prüfe dein Angebot und die Zahlungsfrist im Portal.',
    'Waitlist place offered',
    'a place is available for your entry. Please check your offer and payment deadline in the portal.',
  ],
};
const htmlEscapes: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
/**
 * HTML body of a participant notification, derived from its plain text: the text is escaped
 * (placeholders are escaped again when filled), line breaks are kept, and the entry link
 * becomes a button. A link placeholder without a label stays a plain link.
 */
export function participantNotificationHtml(text: string): string {
  const html = text
    .replace(/[&<>"']/g, (c) => htmlEscapes[c]!)
    .replace(/\r?\n/g, '<br>')
    .replace(
      /(?:(Zu deiner Nennung|Go to your entry):[ \t]*)?{{\s*portalUrl\s*}}/g,
      (_match, label: string | undefined) =>
        label
          ? `<a href="{{portalUrl}}" style="display:inline-block;margin-top:12px;padding:10px 18px;background:#15803d;color:#ffffff;text-decoration:none;border-radius:4px">${label}</a>`
          : '<a href="{{portalUrl}}">{{portalUrl}}</a>',
    );
  return `<p>${html}</p>`;
}
export function defaultParticipantNotificationSettings(): ParticipantNotificationSettings {
  return Object.fromEntries(
    Object.entries(messages).map(
      ([key, [deSubject, deText, enSubject, enText]]) => [
        key,
        {
          de: {
            enabled: true,
            subject: `${deSubject}: {{eventName}}`,
            text: `Hallo {{recipientName}},\n\n${deText}\n\nVeranstaltung: {{eventName}}\nZu deiner Nennung: {{portalUrl}}`,
          },
          en: {
            enabled: true,
            subject: `${enSubject}: {{eventName}}`,
            text: `Hello {{recipientName}},\n\n${enText}\n\nEvent: {{eventName}}\nGo to your entry: {{portalUrl}}`,
          },
        },
      ],
    ),
  ) as ParticipantNotificationSettings;
}
export interface ParticipantNotificationSettingsRepository {
  get(
    ctx: Pick<RequestContext, 'organizationId'>,
  ): Promise<ParticipantNotificationSettings>;
  update(
    ctx: RequestContext,
    settings: ParticipantNotificationSettings,
  ): Promise<ParticipantNotificationSettings>;
}
