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
    'Nennung angenommen',
    'deine Nennung wurde angenommen.',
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
export function defaultParticipantNotificationSettings(): ParticipantNotificationSettings {
  return Object.fromEntries(
    Object.entries(messages).map(
      ([key, [deSubject, deText, enSubject, enText]]) => [
        key,
        {
          de: {
            enabled: true,
            subject: `${deSubject}: {{eventName}}`,
            text: `Hallo {{recipientName}},\n\n${deText}\n\nVeranstaltung: {{eventName}}\nDeine Nennung ansehen (den persönlichen Zugangslink schicken wir dir auf Anfrage per E-Mail): {{portalUrl}}`,
          },
          en: {
            enabled: true,
            subject: `${enSubject}: {{eventName}}`,
            text: `Hello {{recipientName}},\n\n${enText}\n\nEvent: {{eventName}}\nView your entry (we email you a personal access link on request): {{portalUrl}}`,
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
