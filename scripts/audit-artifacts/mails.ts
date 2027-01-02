// Audit helper: renders one German sample per mail template without a running stack.
import {
  defaultMailTemplate,
  mailTemplateContracts,
  renderMailTemplate,
  type MailTemplateKey,
} from '../../packages/worker/src/mail.js';

export const demo = {
  event: 'Historischer Bergpreis 2027',
  driver: 'Paul Hagedorn',
  club: 'MSC Bergland e. V.',
  className: 'M4 bis 250',
  startNumber: '169',
};
const branding = {
  name: demo.club,
  color: '#1F5E46',
  contactEmail: 'nennung@msc-bergland.example',
  address: 'MSC Bergland e. V., Bergstraße 12, 09123 Musterstadt',
  imprintUrl: 'https://msc-bergland.example/impressum',
  privacyUrl: 'https://msc-bergland.example/datenschutz',
};
const base: Record<string, string> = {
  recipientName: demo.driver,
  eventName: demo.event,
  className: demo.className,
  startNumber: demo.startNumber,
  amount: '95,00 €',
  dueDate: '15. Mai 2027',
  paymentReference: 'RF74169271500',
  paymentInfo:
    'Überweisung an MSC Bergland e. V., IBAN DE02 1203 0000 0000 2020 51',
  reason: 'Der Fahrzeugschein ist nicht lesbar. Bitte lade ihn erneut hoch.',
  portalUrl: 'https://nennung.msc-bergland.example/p/abc123',
  verificationUrl: 'https://nennung.msc-bergland.example/verify/abc123',
  resumeUrl: 'https://nennung.msc-bergland.example/resume/abc123',
  linkUrl: 'https://nennung.msc-bergland.example/link/abc123',
  paymentSummary: 'Nenngeld 95,00 € bis 15. Mai 2027, Überweisung',
  driverName: demo.driver,
  code: '482 913',
  statusKey: 'technical',
  statusLabelDe: 'Technische Abnahme',
  statusLabelEn: 'Technical inspection',
  driverNote: 'Bitte bringe Helm und Overall zur Abnahme mit.',
  subject: 'Wichtige Hinweise zum Fahrerlager',
  body: 'Liebe Teilnehmer,\nFahrerlager öffnet Samstag um 7:00 Uhr.\nBitte Lärmschutzmatten nutzen.',
  replyTo: 'paul.hagedorn@example.org',
  ticketId: 'T-1042',
  decision: 'genehmigt',
  fieldLabel: 'Fahrzeug',
  oldValue: 'BMW 2002',
  newValue: 'BMW 2002 tii',
  role: 'event_admin',
  organizationName: demo.club,
  invitedBy: 'Petra Vogel',
  expiresAt: '2027-05-20T10:00:00Z',
  eventNames: demo.event,
};

export interface MailSample {
  key: string;
  subject: string;
  html: string;
  text: string;
}

export function renderAllMails(): MailSample[] {
  return (Object.keys(mailTemplateContracts) as MailTemplateKey[]).map(
    (key) => {
      const values: Record<string, string> = {};
      for (const name of mailTemplateContracts[key])
        values[name] = base[name] ?? '';
      const mail = renderMailTemplate(
        defaultMailTemplate(key, 'de'),
        key,
        { ...base, ...values },
        {
          branding,
          locale: 'de',
        },
      );
      return { key, ...mail };
    },
  );
}
