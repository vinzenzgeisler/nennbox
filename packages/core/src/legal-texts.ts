import { legalWaiverEn } from './legal-waiver-en.js';
import { defaultWaiverText } from './print-waiver-text.js';
import { legalPrivacyText } from './legal-privacy.js';
import { legalParticipationTerms } from './legal-participation.js';

export const legalTemplateVersion = '2026-12-05.1';
export const legalTextKinds = [
  'privacy',
  'terms',
  'imprint',
  'health',
  'media',
  'memory',
  'waiver',
] as const;
export type LegalTextKind = (typeof legalTextKinds)[number];
export interface LegalTemplateContext {
  name: string;
  address?: string | null;
  contactEmail?: string | null;
  imprintUrl?: string | null;
  privacyUrl?: string | null;
  eventName?: string | null;
  eventDate?: string | null;
  smtpProvider?: string | null;
  hostingOperator?: string | null;
  stripeEnabled?: boolean;
  imapHost?: string;
  imapMailbox?: string;
  participantRetentionMonths?: number;
  language?: 'de' | 'en';
}
/** Plain text only: callers must escape at HTML boundaries, never interpret as markup. */
export function renderLegalTemplate(
  kind: LegalTextKind,
  context: LegalTemplateContext,
): string {
  const en = context.language === 'en';
  const name =
    context.name.trim() || (en ? 'the organiser' : 'der Veranstalter');
  const contact =
    context.contactEmail?.trim() ||
    (en
      ? 'the organiser via the event contact'
      : 'den Veranstalter über den Veranstaltungskontakt');
  const event =
    context.eventName?.trim() || (en ? 'the event' : 'die Veranstaltung');
  const heading = [
    name,
    context.address?.trim(),
    context.contactEmail?.trim(),
    context.eventName?.trim(),
    context.eventDate?.trim(),
  ]
    .filter(Boolean)
    .join('\n');
  const withdraw = en
    ? `Consent is voluntary and may be withdrawn at any time with effect for the future by contacting ${contact}. Withdrawal does not affect the lawfulness of processing before withdrawal. Participation does not depend on this optional consent.`
    : `Die Einwilligung ist freiwillig und jederzeit mit Wirkung für die Zukunft widerrufbar: ${contact}. Die Rechtmäßigkeit der Verarbeitung bis zum Widerruf bleibt unberührt. Die Teilnahme ist nicht von dieser optionalen Einwilligung abhängig.`;
  let text: string;
  switch (kind) {
    case 'privacy':
      text = legalPrivacyText(context);
      break;
    case 'terms':
      text = legalParticipationTerms(context);
      break;
    case 'imprint':
      text = en
        ? `Legal notice\n${heading}\n\nBefore publication, complete the authorised representatives, register and registration number, VAT ID where applicable and any further information required under Section 5 DDG. Do not invent missing information.`
        : `Impressum\n${heading}\n\nVor Veröffentlichung vertretungsberechtigte Personen, zuständiges Register und Registernummer, gegebenenfalls Umsatzsteuer-ID sowie weitere nach § 5 DDG erforderliche Angaben ergänzen. Fehlende Angaben nicht erfinden.`;
      break;
    case 'health':
      text = en
        ? `I explicitly consent to ${name} processing the health information I provide for safe organisation and emergency care at ${event} (Art. 9(2)(a) GDPR). Only authorised personnel who need these data may access them. Health data are deleted no later than 14 days after the event ends and are not stored in participant memory.\n\n${withdraw}`
        : `Ich willige ausdrücklich ein, dass ${name} meine angegebenen Gesundheitsdaten zur sicheren Organisation und Notfallversorgung bei ${event} verarbeitet (Art. 9 Abs. 2 lit. a DSGVO). Zugriff erhalten nur hierfür zuständige Personen. Die Daten werden spätestens 14 Tage nach Veranstaltungsende gelöscht und nicht im Teilnehmer-Memory gespeichert.\n\n${withdraw}`;
      break;
    case 'media':
      text = en
        ? `I consent to ${name} using photographs and videos in which I am recognisable, taken at ${event}, for the event report, the organiser's website and its own social media channels (Art. 6(1)(a) GDPR).\n\n${withdraw}`
        : `Ich willige ein, dass ${name} Foto- und Videoaufnahmen, auf denen ich im Rahmen von ${event} erkennbar bin, für den Veranstaltungsbericht, die eigene Website und eigene Social-Media-Kanäle verwendet (Art. 6 Abs. 1 lit. a DSGVO).\n\n${withdraw}`;
      break;
    case 'memory':
      text = en
        ? `I separately consent to ${name} storing my own non-medical profile and vehicle data and my valid participation documents to prefill future registrations. This purpose is separate from processing a particular event. Data are deleted on withdrawal or, by default, after 24 months without use (the configured period applies). Health data, passenger data and emergency contacts are not included.\n\n${withdraw}`
        : `Ich willige gesondert ein, dass ${name} meine eigenen nichtmedizinischen Profil- und Fahrzeugdaten sowie meine gültigen Teilnahmeunterlagen zum Vorausfüllen künftiger Anmeldungen speichert. Dieser Zweck ist von der Abwicklung einer einzelnen Veranstaltung getrennt. Löschung bei Widerruf oder standardmäßig nach 24 Monaten ohne Nutzung (maßgeblich ist die eingestellte Frist). Gesundheitsdaten, Beifahrerdaten und Notfallkontakte sind nicht enthalten.\n\n${withdraw}`;
      break;
    case 'waiver':
      text = (
        en
          ? legalWaiverEn
              .replaceAll('{name}', name)
              .replaceAll('{event}', event)
          : defaultWaiverText
      )
        .replaceAll('{verein}', name)
        .replaceAll('{veranstaltung}', event)
        .replace(
          'Die Veranstaltung wird als Präsentationsfahrt historischer Motorsportfahrzeuge durchgeführt. ',
          '',
        );
      break;
  }
  // Missing inputs produce natural-language omissions, never unresolved template tokens.
  if (/\{[^{}]+\}/.test(text))
    throw new Error('Unresolved legal template placeholder');
  return text;
}
