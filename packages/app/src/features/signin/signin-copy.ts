import type { AuthLocale } from '../../auth.js';

export type SignInCopy = {
  title: string;
  subtitle: string;
  emailLabel: string;
  emailHint: string;
  next: string;
  sending: string;
  passkeySignIn: string;
  passkeySigningIn: string;
  passkeyOr: string;
  passkeyFailed: string;
  back: string;
  codeTitle: string;
  codeSent: (email: string) => string;
  codeLabel: string;
  verify: string;
  verifying: string;
  codeInvalid: string;
  unavailable: string;
  resend: string;
  resent: string;
  otherAddress: string;
  missingTitle: string;
  missingSteps: [string, string, string];
  participantHint: string;
  participantLink: string;
  edition: (host: string) => string;
  switchLocale: string;
  noAccessTitle: string;
  noAccessBody: string;
  signOut: string;
  loading: string;
  unavailablePage: string;
  notConfigured: string;
  setupTitle: string;
  setupLead: string;
  setupEmailHint: string;
  setupTokenLabel: string;
  setupTokenHint: string;
  setupNext: string;
  setupUnavailable: string;
  inviteTitle: string;
  inviteIntro: string;
  inviteSignedIn: (name: string) => string;
  inviteAccept: string;
  inviteAccepting: string;
  inviteAccepted: string;
  inviteContinue: string;
  inviteBroken: string;
  inviteWrongAddress: string;
  inviteInvalid: string;
  inviteIncomplete: string;
};

export const signInCopy: Record<AuthLocale, SignInCopy> = {
  de: {
    title: 'Anmelden',
    subtitle: 'Für die Mitarbeiter deines Vereins.',
    emailLabel: 'E-Mail-Adresse',
    emailHint: 'Die Adresse, mit der dich dein Verein eingeladen hat.',
    next: 'Weiter',
    sending: 'Code wird gesendet…',
    passkeySignIn: 'Mit Passkey anmelden',
    passkeySigningIn: 'Passkey wird geprüft…',
    passkeyOr: 'oder mit E-Mail-Code',
    passkeyFailed:
      'Der Passkey wurde nicht erkannt oder abgebrochen. Versuche es erneut oder nutze den E-Mail-Code.',
    back: 'Zurück',
    codeTitle: 'Code eingeben',
    codeSent: (email) =>
      `Wir haben dir einen sechsstelligen Code an ${email} geschickt. Er gilt zehn Minuten.`,
    codeLabel: 'Sechsstelliger Code',
    verify: 'Anmelden',
    verifying: 'Code wird geprüft…',
    codeInvalid:
      'Der Code stimmt nicht oder ist abgelaufen. Prüfe die Eingabe oder fordere einen neuen Code an.',
    unavailable:
      'Das hat gerade nicht geklappt. Bitte versuche es in einer Minute erneut.',
    resend: 'Neuen Code senden',
    resent: 'Ein neuer Code ist unterwegs.',
    otherAddress: 'Andere Adresse',
    missingTitle: 'Code nicht angekommen?',
    missingSteps: [
      'Schau im Spam-Ordner nach. Der Absender ist dein Verein, nicht NENNBOX.',
      'Prüfe, ob die Adresse genau die ist, mit der du eingeladen wurdest.',
      'Fordere einen neuen Code an. Nach einem neuen Code gilt nur noch der letzte.',
    ],
    participantHint:
      'Du hast genannt und suchst deine Nennung? Dafür brauchst du kein Konto.',
    participantLink: 'Zugangslink anfordern',
    edition: (host) => `NENNBOX Community · ${host}`,
    switchLocale: 'English',
    noAccessTitle: 'Noch kein Verein',
    noAccessBody:
      'Du bist angemeldet, gehörst aber noch zu keinem Verein. Bitte jemanden aus dem Nennbüro, dich einzuladen. Die Einladung geht an genau diese Adresse.',
    signOut: 'Abmelden',
    loading: 'NENNBOX lädt…',
    unavailablePage: 'Die Anmeldung ist derzeit nicht verfügbar.',
    notConfigured: 'Die Anmeldung ist noch nicht eingerichtet.',
    setupTitle: 'Ersteinrichtung',
    setupLead:
      'Lege das erste Administratorkonto an. Du brauchst den Einrichtungscode des Betreibers und deine E-Mail-Adresse.',
    setupEmailHint: 'Mit dieser Adresse meldest du dich künftig an.',
    setupTokenLabel: 'Einrichtungscode',
    setupTokenHint:
      'Den Link mit dem Code zeigt dir der Server: docker compose exec api node deploy/nennbox-cli.mjs setup-link (oder die Einstellung SETUP_TOKEN).',
    setupNext: 'Weiter',
    setupUnavailable:
      'Die Ersteinrichtung ist nicht (mehr) verfügbar. Melde dich normal an oder frage den Betreiber.',
    inviteTitle: 'Du bist eingeladen',
    inviteIntro:
      'Melde dich mit der Adresse an, an die die Einladung geschickt wurde. Dafür bekommst du einen Code per E-Mail, ein Passwort brauchst du nicht.',
    inviteSignedIn: (name) =>
      `Angemeldet als ${name}. Mit „Einladung annehmen“ trittst du dem Team bei.`,
    inviteAccept: 'Einladung annehmen',
    inviteAccepting: 'Einladung wird angenommen…',
    inviteAccepted: 'Du bist jetzt Teil des Teams.',
    inviteContinue: 'Zur Verwaltung',
    inviteBroken:
      'Der Einladungslink ist unvollständig oder ungültig. Bitte öffne den vollständigen Link aus der E-Mail.',
    inviteWrongAddress:
      'Diese Einladung gehört zu einer anderen E-Mail-Adresse. Melde dich ab und mit der eingeladenen Adresse an.',
    inviteInvalid:
      'Die Einladung ist ungültig, abgelaufen oder wurde schon verwendet. Bitte frage im Nennbüro nach einer neuen Einladung.',
    inviteIncomplete:
      'Die Einladung wurde angenommen, die Anmeldung aber nicht abgeschlossen. Bitte öffne die Anwendung neu.',
  },
  en: {
    title: 'Sign in',
    subtitle: 'For your club’s staff.',
    emailLabel: 'Email address',
    emailHint: 'The address your club invited you with.',
    next: 'Continue',
    sending: 'Sending code…',
    passkeySignIn: 'Sign in with a passkey',
    passkeySigningIn: 'Checking passkey…',
    passkeyOr: 'or with an email code',
    passkeyFailed:
      'The passkey was not recognized or was cancelled. Try again or use an email code.',
    back: 'Back',
    codeTitle: 'Enter code',
    codeSent: (email) =>
      `We have sent a six-digit code to ${email}. It is valid for ten minutes.`,
    codeLabel: 'Six-digit code',
    verify: 'Sign in',
    verifying: 'Checking code…',
    codeInvalid:
      'The code is wrong or has expired. Check what you typed or request a new code.',
    unavailable: 'That did not work. Please try again in a minute.',
    resend: 'Send a new code',
    resent: 'A new code is on its way.',
    otherAddress: 'Use another address',
    missingTitle: 'Code did not arrive?',
    missingSteps: [
      'Check your spam folder. The sender is your club, not NENNBOX.',
      'Check that the address is exactly the one you were invited with.',
      'Request a new code. Only the latest code works.',
    ],
    participantHint:
      'Did you enter an event and are looking for your entry? You do not need an account.',
    participantLink: 'Request an access link',
    edition: (host) => `NENNBOX Community · ${host}`,
    switchLocale: 'Deutsch',
    noAccessTitle: 'No club yet',
    noAccessBody:
      'You are signed in but do not belong to a club yet. Ask someone from the entry office to invite you. The invitation goes to exactly this address.',
    signOut: 'Sign out',
    loading: 'NENNBOX is loading…',
    unavailablePage: 'Sign-in is currently unavailable.',
    notConfigured: 'Sign-in has not been set up yet.',
    setupTitle: 'First-time setup',
    setupLead:
      'Create the first administrator account. You need the operator’s setup code and your email address.',
    setupEmailHint: 'You will sign in with this address from now on.',
    setupTokenLabel: 'Setup code',
    setupTokenHint:
      'The server shows the link with the code: docker compose exec api node deploy/nennbox-cli.mjs setup-link (or the SETUP_TOKEN setting).',
    setupNext: 'Continue',
    setupUnavailable:
      'First-time setup is not (or no longer) available. Sign in normally or ask the operator.',
    inviteTitle: 'You are invited',
    inviteIntro:
      'Sign in with the address the invitation was sent to. You will get a code by email; no password is needed.',
    inviteSignedIn: (name) =>
      `Signed in as ${name}. “Accept invitation” joins you to the team.`,
    inviteAccept: 'Accept invitation',
    inviteAccepting: 'Accepting invitation…',
    inviteAccepted: 'You are now part of the team.',
    inviteContinue: 'Go to administration',
    inviteBroken:
      'The invitation link is incomplete or invalid. Please open the full link from the email.',
    inviteWrongAddress:
      'This invitation belongs to a different email address. Sign out and sign in with the invited address.',
    inviteInvalid:
      'The invitation is invalid, expired or already used. Ask the entry office for a new invitation.',
    inviteIncomplete:
      'The invitation was accepted but sign-in did not complete. Please reopen the application.',
  },
};

const storageKey = 'nennbox.auth.locale';

/** Stored choice, then the browser language; German is the default. */
export function detectAuthLocale(): AuthLocale {
  if (typeof window === 'undefined') return 'de';
  try {
    const stored = window.localStorage.getItem(storageKey);
    if (stored === 'de' || stored === 'en') return stored;
  } catch {
    /* storage may be unavailable */
  }
  return /^en\b/i.test(window.navigator.language) ? 'en' : 'de';
}

export function storeAuthLocale(locale: AuthLocale): void {
  try {
    window.localStorage.setItem(storageKey, locale);
  } catch {
    /* ignore */
  }
}
