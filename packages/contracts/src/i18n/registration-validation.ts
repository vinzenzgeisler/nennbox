import type { MessageCatalog, ParticipantLocale } from '../i18n.js';

const de = {
  retry: 'Bitte prüfe deine Angaben und versuche es erneut.',
  minAge: 'Das Mindestalter dieser Organisation ist noch nicht erreicht.',
  consentUnavailable:
    'Die Anmeldung ist nicht verfügbar, weil für diese Veranstaltung kein Einwilligungstext hinterlegt ist.',
  emailError: 'Bitte gib eine gültige E-Mail-Adresse ein.',
  passengerRequired: 'Für diese Klasse ist ein Beifahrer erforderlich.',
  requiredConsent: 'Bitte bestätige alle erforderlichen Bedingungen.',
} as const;
export type RegistrationValidationKey = keyof typeof de;

export const registrationValidationCatalogs = {
  de: { metadata: { status: 'source' }, messages: de },
  en: {
    metadata: { status: 'translated' },
    messages: {
      retry: 'Check your details and try again.',
      minAge:
        'The driver does not meet the organization’s minimum age requirement.',
      consentUnavailable:
        'Registration is not available because this event has no published consent text.',
      emailError: 'Enter a valid email address.',
      passengerRequired: 'This class requires a co-driver.',
      requiredConsent: 'Please accept all required terms.',
    },
  },
  cs: {
    metadata: {
      status: 'machine-review-pending',
      note: 'maschinell erstellt, Prüfung durch Muttersprachler ausstehend',
    },
    messages: {
      retry: 'Zkontroluj své údaje a zkus to znovu.',
      minAge:
        'Jezdec ještě nedosáhl minimálního věku stanoveného touto organizací.',
      consentUnavailable:
        'Přihlášení není dostupné, protože pro tento závod není zveřejněn text souhlasu.',
      emailError: 'Zadej platnou e-mailovou adresu.',
      passengerRequired: 'V této třídě je vyžadován spolujezdec.',
      requiredConsent: 'Potvrď prosím všechny povinné podmínky.',
    },
  },
  pl: {
    metadata: {
      status: 'machine-review-pending',
      note: 'maschinell erstellt, Prüfung durch Muttersprachler ausstehend',
    },
    messages: {
      retry: 'Sprawdź swoje dane i spróbuj ponownie.',
      minAge:
        'Kierowca nie osiągnął jeszcze minimalnego wieku wymaganego przez tę organizację.',
      consentUnavailable:
        'Zgłoszenie jest niedostępne, ponieważ dla tych zawodów nie opublikowano treści zgody.',
      emailError: 'Podaj prawidłowy adres e-mail.',
      passengerRequired: 'W tej klasie wymagany jest pilot.',
      requiredConsent: 'Zaakceptuj wszystkie wymagane warunki.',
    },
  },
} as const satisfies Record<
  ParticipantLocale,
  MessageCatalog<RegistrationValidationKey>
>;
