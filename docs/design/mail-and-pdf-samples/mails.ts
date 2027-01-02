import { day, demo, eur, time } from './lib.js';
import type { MailSpec } from './mail-template.js';

const facts: [string, string][] = [
  ['Veranstaltung', demo.event],
  ['Fahrer', demo.driver],
  ['Klasse', demo.className],
  ['Startnummer', String(demo.startNumber)],
];
const pay = `Bitte überweise ${eur(demo.amountCents)} bis zum ${day(demo.due)}.`;

export const mails: Record<string, MailSpec> = {
  'anmelde-code': {
    subject: 'Dein Anmelde-Code: 482 913',
    preheader: 'Gültig für 10 Minuten. Gib ihn nicht weiter.',
    title: 'Dein Anmelde-Code',
    lead: 'Gib diesen Code im geöffneten Fenster ein, um dich anzumelden.',
    code: '482 913',
    steps: [
      'Tippe den Code innerhalb von 10 Minuten ein.',
      'Danach bist du angemeldet und siehst deine Nennung.',
    ],
    note: 'Du hast dich nicht angemeldet? Dann ignoriere diese Mail, es passiert nichts.',
  },
  nennbestaetigung: {
    subject: `Wir haben deine Nennung erhalten – ${demo.event}`,
    preheader: `Startnummer ${demo.startNumber} ist vorgemerkt. Wir melden uns nach der Prüfung.`,
    title: 'Deine Nennung ist eingegangen',
    lead: `Hallo Paul, danke für deine Nennung. Wir prüfen sie und geben dir Bescheid.`,
    facts: [...facts, ['Nenngeld', eur(demo.amountCents)]],
    cta: { label: 'Nennung ansehen' },
    steps: [
      'Wir prüfen deine Nennung und melden uns per Mail.',
      pay,
      'Änderungen kannst du bis zum Meldeschluss selbst vornehmen.',
    ],
  },
  zulassung: {
    subject: `Du bist dabei – ${demo.event}`,
    preheader: `Zugelassen mit Startnummer ${demo.startNumber}. Einlass am ${day(demo.start)} ab ${time('2027-06-12T05:00:00Z')}.`,
    title: 'Du bist zugelassen',
    lead: 'Hallo Paul, deine Nennung ist angenommen. Wir freuen uns auf dich.',
    facts: [
      ...facts,
      ['Datum', day(demo.start)],
      ['Einlass', time(demo.start)],
    ],
    cta: { label: 'Bestätigung öffnen' },
    steps: [
      pay,
      'Bring Lizenz und Fahrzeugpapiere zur Papierabnahme mit.',
      'Die Bestätigung als PDF findest du im Link oben.',
    ],
  },
  ablehnung: {
    subject: `Keine Zulassung – ${demo.event}`,
    preheader: 'Leider können wir deine Nennung nicht annehmen.',
    title: 'Leider keine Zulassung',
    lead: `Hallo Paul, wir können deine Nennung für die Klasse ${demo.className} nicht annehmen. Die Klasse ist ausgebucht.`,
    facts: [facts[0]!, facts[1]!, facts[2]!],
    cta: { label: 'Nennung ansehen', secondary: true },
    steps: [
      'Für dich entstehen keine Kosten. Bereits gezahltes Nenngeld erstatten wir.',
      'Bei Fragen antworte einfach auf diese Mail.',
    ],
  },
  zahlungserinnerung: {
    subject: `Erinnerung: Nenngeld offen – ${demo.event}`,
    preheader: `${eur(demo.amountCents)} sind bis zum ${day(demo.due)} fällig.`,
    title: 'Dein Nenngeld ist noch offen',
    lead: `Hallo Paul, wir haben ${eur(demo.amountCents)} noch nicht erhalten. Bitte überweise bis zum ${day(demo.due)}.`,
    facts: [
      ['Betrag', eur(demo.amountCents)],
      ['Fällig bis', day(demo.due)],
      ['IBAN', demo.iban],
      ['Verwendungszweck', `Bergpreis 2027 · Nr. ${demo.startNumber}`],
    ],
    cta: { label: 'Zahlungsdetails ansehen' },
    steps: [
      'Überweise den Betrag mit dem Verwendungszweck.',
      'Wir bestätigen den Eingang per Mail.',
      'Schon bezahlt? Dann danke, diese Mail hat sich überschnitten.',
    ],
  },
};
