import type { AuthLocale } from '../../auth.js';

export type MailFailure =
  | 'host_not_found'
  | 'connection_refused'
  | 'timeout'
  | 'tls'
  | 'auth'
  | 'sender_rejected'
  | 'recipient_rejected'
  | 'unknown';

export type SetupCopy = {
  accessTitle: string;
  progressLabel: string;
  reviewTitle: string;
  reviewAccess: string;
  reviewClub: string;
  reviewMail: string;
  reviewMailUnchecked: string;
  reviewFinish: string;
  reviewBack: string;
  stepsLabel: string;
  stepsDone: string;
  steps: [string, string, string, string];
  clubTitle: string;
  clubLoading: string;
  clubLead: string;
  clubName: string;
  clubNameHint: string;
  clubAddress: string;
  clubAddressHint: string;
  clubImprint: string;
  clubPrivacy: string;
  clubLegalHint: string;
  clubUrlInvalid: string;
  clubNameRequired: string;
  clubSave: string;
  clubSaving: string;
  clubSaveFailed: string;
  mailTitle: string;
  mailLead: string;
  mailTo: string;
  mailSend: string;
  mailSending: string;
  mailResend: string;
  mailSuccess: (to: string) => string;
  mailContinue: string;
  mailContinueAnyway: string;
  mailTooMany: string;
  mailServerDown: string;
  mailDetail: string;
  mailFailure: Record<MailFailure, string>;
  preTitle: string;
  preLead: string;
};

export const setupCopy: Record<AuthLocale, SetupCopy> = {
  de: {
    stepsLabel: 'Ersteinrichtung',
    accessTitle: 'Willkommen bei NENNBOX',
    stepsDone: 'erledigt',
    steps: ['Zugang', 'Verein', 'E-Mail', 'Prüfen'],
    progressLabel: 'Fortschritt der Einrichtung',
    reviewTitle: 'Bereit für deine Veranstaltung',
    reviewAccess: 'Zugang bestätigt',
    reviewClub: 'Vereinsdaten gespeichert',
    reviewMail: 'Mailversand erfolgreich getestet. Prüfe deinen Posteingang.',
    reviewMailUnchecked:
      'Mailversand nicht bestätigt. Du kannst den Test wiederholen oder die Einrichtung trotzdem abschließen.',
    reviewFinish: 'Veranstaltung einrichten',
    reviewBack: 'Zurück zum Mailtest',
    clubTitle: 'Dein Verein',
    clubLoading: 'Vereinsdaten werden geladen…',
    clubLead:
      'Diese Angaben stehen später in Mails und Dokumenten. Du kannst sie jederzeit in den Einstellungen ändern.',
    clubName: 'Name des Vereins',
    clubNameHint: 'So tritt der Verein gegenüber Teilnehmenden auf.',
    clubAddress: 'Anschrift',
    clubAddressHint:
      'Straße, PLZ und Ort. Erscheint in der Fußzeile der Mails.',
    clubImprint: 'Link zum Impressum',
    clubPrivacy: 'Link zur Datenschutzerklärung',
    clubLegalHint:
      'Die vollständige Adresse mit https://, zum Beispiel https://verein.example/impressum.',
    clubUrlInvalid:
      'Das ist keine gültige Webadresse. Sie muss mit https:// beginnen.',
    clubNameRequired: 'Bitte gib den Namen des Vereins an.',
    clubSave: 'Speichern und weiter',
    clubSaving: 'Wird gespeichert…',
    clubSaveFailed:
      'Das Speichern hat nicht geklappt. Bitte versuche es in einer Minute erneut.',
    mailTitle: 'E-Mail-Versand prüfen',
    mailLead:
      'NENNBOX schickt Anmelde-Codes und Bestätigungen über das Postfach, das du in der .env eingetragen hast. Wir senden jetzt eine Testmail, damit du sicher bist, dass es klappt.',
    mailTo: 'Testmail an',
    mailSend: 'Testmail senden',
    mailSending: 'Wird gesendet…',
    mailResend: 'Noch einmal senden',
    mailSuccess: (to) =>
      `Die Testmail ist unterwegs an ${to}. Schau in dein Postfach, auch im Spam-Ordner.`,
    mailContinue: 'Weiter zur Prüfung',
    mailContinueAnyway: 'Trotzdem weiter',
    mailTooMany:
      'Zu viele Versuche. Warte eine Minute und versuche es noch einmal.',
    mailServerDown:
      'NENNBOX ist gerade nicht erreichbar. Bitte versuche es gleich noch einmal.',
    mailDetail: 'Antwort des Mailservers',
    mailFailure: {
      host_not_found:
        'Den Mailserver gibt es unter diesem Namen nicht. Prüfe SMTP_HOST in der .env auf Tippfehler.',
      connection_refused:
        'Der Mailserver nimmt auf diesem Port keine Verbindung an. Prüfe SMTP_HOST und SMTP_PORT (üblich sind 587 und 465). Manche Hoster sperren den ausgehenden Port 25.',
      timeout:
        'Der Mailserver antwortet nicht. Prüfe SMTP_HOST und SMTP_PORT und ob dein Server ausgehende Verbindungen erlaubt.',
      tls: 'Die verschlüsselte Verbindung scheitert. Port 465 braucht SMTP_SECURE=true, Port 587 braucht SMTP_SECURE=false.',
      auth: 'Der Mailserver lehnt Benutzername oder Passwort ab. Prüfe SMTP_USER und SMTP_PASSWORD. Viele Anbieter verlangen ein eigenes SMTP-Passwort statt des Login-Passworts.',
      sender_rejected:
        'Der Mailserver akzeptiert den Absender nicht. SMTP_FROM oder seine Domain muss beim Anbieter freigegeben und verifiziert sein.',
      recipient_rejected:
        'Der Mailserver hat die Empfängeradresse abgelehnt. Prüfe die Adresse und versuche es noch einmal.',
      unknown:
        'Der Versand ist fehlgeschlagen. Die Antwort des Mailservers steht unten; Hilfe findest du in der Anleitung unter „Fehlerbehebung“.',
    },
    preTitle: 'Kommt der Code nicht an? E-Mail-Versand prüfen',
    preLead:
      'Bevor es einen Administrator gibt, kannst du den Mailversand mit dem Einrichtungscode testen.',
  },
  en: {
    stepsLabel: 'First-time setup',
    accessTitle: 'Welcome to NENNBOX',
    stepsDone: 'done',
    steps: ['Access', 'Club', 'Email delivery', 'Review'],
    progressLabel: 'Setup progress',
    reviewTitle: 'Ready for your event',
    reviewAccess: 'Access confirmed',
    reviewClub: 'Club details saved',
    reviewMail: 'Test email sent successfully. Check your inbox.',
    reviewMailUnchecked:
      'Email delivery is not confirmed. You can repeat the test or finish setup anyway.',
    reviewFinish: 'Set up an event',
    reviewBack: 'Back to email test',
    clubTitle: 'Your club',
    clubLoading: 'Loading club details…',
    clubLead:
      'These details appear in emails and documents later. You can change them in Settings at any time.',
    clubName: 'Club name',
    clubNameHint: 'How the club presents itself to participants.',
    clubAddress: 'Postal address',
    clubAddressHint:
      'Street, postal code and city. Shown in the footer of emails.',
    clubImprint: 'Link to the legal notice (Impressum)',
    clubPrivacy: 'Link to the privacy policy',
    clubLegalHint:
      'The full address including https://, for example https://club.example/imprint.',
    clubUrlInvalid:
      'That is not a valid web address. It must start with https://.',
    clubNameRequired: 'Please enter the club name.',
    clubSave: 'Save and continue',
    clubSaving: 'Saving…',
    clubSaveFailed: 'Saving did not work. Please try again in a minute.',
    mailTitle: 'Check email delivery',
    mailLead:
      'NENNBOX sends sign-in codes and confirmations through the mailbox you entered in .env. We send a test email now so you know it works.',
    mailTo: 'Send test email to',
    mailSend: 'Send test email',
    mailSending: 'Sending…',
    mailResend: 'Send again',
    mailSuccess: (to) =>
      `The test email is on its way to ${to}. Check your inbox, including spam.`,
    mailContinue: 'Continue to review',
    mailContinueAnyway: 'Continue anyway',
    mailTooMany: 'Too many attempts. Wait a minute and try again.',
    mailServerDown:
      'NENNBOX is not reachable right now. Please try again shortly.',
    mailDetail: 'Reply from the mail server',
    mailFailure: {
      host_not_found:
        'There is no mail server under that name. Check SMTP_HOST in .env for typos.',
      connection_refused:
        'The mail server does not accept connections on that port. Check SMTP_HOST and SMTP_PORT (587 and 465 are common). Some hosts block outgoing port 25.',
      timeout:
        'The mail server does not answer. Check SMTP_HOST and SMTP_PORT, and that your server may open outgoing connections.',
      tls: 'The encrypted connection fails. Port 465 needs SMTP_SECURE=true, port 587 needs SMTP_SECURE=false.',
      auth: 'The mail server rejects the user name or password. Check SMTP_USER and SMTP_PASSWORD. Many providers require a dedicated SMTP password instead of the login password.',
      sender_rejected:
        'The mail server does not accept the sender. SMTP_FROM or its domain must be approved and verified with your provider.',
      recipient_rejected:
        'The mail server rejected the recipient address. Check the address and try again.',
      unknown:
        'Sending failed. The mail server’s reply is shown below; see “Troubleshooting” in the guide for help.',
    },
    preTitle: 'Code not arriving? Check email delivery',
    preLead:
      'Before an administrator exists, you can test mail delivery with the setup code.',
  },
};
