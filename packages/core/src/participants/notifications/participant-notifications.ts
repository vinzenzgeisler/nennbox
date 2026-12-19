import type {
  ParticipantNotificationSettings,
  ParticipantNotificationKey,
} from '@nennbox/contracts';
import { ParticipantNotificationSettingsSchema as SettingsSchema } from '@nennbox/contracts';
import type { RequestContext } from '../../context.js';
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
  'payment-reminder-1': [
    'Zahlungserinnerung',
    'zu deiner Nennung ist noch ein Betrag von {{amount}} offen (Verwendungszweck {{paymentReference}}, fällig am {{dueDate}}). Falls du bereits bezahlt hast, ignoriere diese Nachricht bitte.',
    'Payment reminder',
    'an amount of {{amount}} is still open for your entry (reference {{paymentReference}}, due on {{dueDate}}). If you have already paid, please ignore this message.',
  ],
  'payment-reminder-2': [
    'Zweite Zahlungserinnerung',
    'wir haben noch keine Zahlung von {{amount}} zu deiner Nennung gefunden (Verwendungszweck {{paymentReference}}, fällig am {{dueDate}}). Bitte überweise den Betrag in den nächsten Tagen. Falls du bereits bezahlt hast, ignoriere diese Nachricht bitte.',
    'Second payment reminder',
    'we have not yet found your payment of {{amount}} for your entry (reference {{paymentReference}}, due on {{dueDate}}). Please pay within the next few days. If you have already paid, please ignore this message.',
  ],
  'payment-methods-changed': [
    'Zahlungsinformationen geändert',
    'die Zahlungsmöglichkeiten für deine Nennung haben sich geändert. Offen ist noch {{amount}} (Verwendungszweck {{paymentReference}}).',
    'Payment details changed',
    'the ways to pay for your entry have changed. {{amount}} is still open (reference {{paymentReference}}).',
  ],
};
/** Keys whose mail carries the payment options instead of the link to the entry. */
const paymentMailKeys = new Set<ParticipantNotificationKey>([
  'payment-reminder-1',
  'payment-reminder-2',
  'payment-methods-changed',
]);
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
          ? `<a href="{{portalUrl}}">${label}</a>`
          : '<a href="{{portalUrl}}">{{portalUrl}}</a>',
    );
  return `<p>${html}</p>`;
}
export function defaultParticipantNotificationSettings(): ParticipantNotificationSettings {
  return Object.fromEntries(
    Object.entries(messages).map(
      ([key, [deSubject, deText, enSubject, enText]]) => {
        const payment = paymentMailKeys.has(key as ParticipantNotificationKey);
        return [
          key,
          {
            de: {
              enabled: true,
              subject: `${deSubject}: {{eventName}}`,
              text: payment
                ? `Hallo {{recipientName}},\n\n${deText}\n\n{{paymentInfo}}\n\nVeranstaltung: {{eventName}}\nZu deiner Nennung: {{portalUrl}}`
                : `Hallo {{recipientName}},\n\n${deText}\n\nVeranstaltung: {{eventName}}\nZu deiner Nennung: {{portalUrl}}`,
            },
            en: {
              enabled: true,
              subject: `${enSubject}: {{eventName}}`,
              text: payment
                ? `Hello {{recipientName}},\n\n${enText}\n\n{{paymentInfo}}\n\nEvent: {{eventName}}\nGo to your entry: {{portalUrl}}`
                : `Hello {{recipientName}},\n\n${enText}\n\nEvent: {{eventName}}\nGo to your entry: {{portalUrl}}`,
            },
          },
        ];
      },
    ),
  ) as ParticipantNotificationSettings;
}
/**
 * Reads stored settings. Keys added after the settings were saved (payment mails)
 * fall back to their defaults, so an older organization keeps working unchanged.
 */
export function readParticipantNotificationSettings(
  stored: unknown,
): ParticipantNotificationSettings {
  return SettingsSchema.parse({
    ...defaultParticipantNotificationSettings(),
    ...(stored && typeof stored === 'object' ? stored : {}),
  });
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
