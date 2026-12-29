import type { AuthLocale } from '../../auth.js';

export type ClubSettingsCopy = {
  title: string;
  description: string;
  identityTitle: string;
  identityDescription: string;
  legalTitle: string;
  legalDescription: string;
  loading: string;
  loadFailed: string;
  readOnly: string;
  addressHint: string;
  save: string;
  saving: string;
  saved: string;
  saveFailed: string;
  addressTooLong: string;
};

/** The assistant's field labels and messages (setup-copy) are reused; these are the settings-only texts. */
export const clubSettingsCopy: Record<AuthLocale, ClubSettingsCopy> = {
  de: {
    title: 'Vereinsdaten',
    description:
      'Name, Anschrift und rechtliche Links deines Vereins. Sie erscheinen in der Fußzeile der Mails an Teilnehmende.',
    identityTitle: 'Name und Anschrift',
    identityDescription: 'Die Kontaktdaten deines Vereins für Teilnehmende.',
    legalTitle: 'Rechtliche Links',
    legalDescription:
      'Verweise auf Impressum und Datenschutzerklärung deines Vereins.',
    loading: 'Vereinsdaten werden geladen …',
    loadFailed:
      'Die Vereinsdaten konnten nicht geladen werden. Bitte versuche es gleich erneut.',
    readOnly: 'Nur Administratoren können die Vereinsdaten ändern.',
    addressHint:
      'Straße, PLZ und Ort. Erscheint in der Fußzeile der Mails. Hat eine Veranstaltung eine eigene Veranstalteranschrift, gilt für sie diese.',
    save: 'Speichern',
    saving: 'Wird gespeichert …',
    saved: 'Vereinsdaten gespeichert.',
    saveFailed:
      'Die Vereinsdaten konnten nicht gespeichert werden. Bitte prüfe deine Berechtigung und versuche es erneut.',
    addressTooLong: 'Die Anschrift darf höchstens 500 Zeichen lang sein.',
  },
  en: {
    title: 'Club details',
    description:
      'Name, postal address and legal links of your club. They appear in the footer of emails to participants.',
    identityTitle: 'Name and address',
    identityDescription: 'Your club’s contact details for participants.',
    legalTitle: 'Legal links',
    legalDescription: 'Links to your club’s legal notice and privacy policy.',
    loading: 'Loading club details …',
    loadFailed: 'The club details could not be loaded. Please try again.',
    readOnly: 'Only administrators can change the club details.',
    addressHint:
      'Street, postal code and city. Shown in the footer of emails. An event with its own organizer address uses that one instead.',
    save: 'Save',
    saving: 'Saving …',
    saved: 'Club details saved.',
    saveFailed:
      'The club details could not be saved. Please check your permission and try again.',
    addressTooLong: 'The address can be at most 500 characters long.',
  },
};
