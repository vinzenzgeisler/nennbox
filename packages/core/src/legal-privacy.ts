import type { LegalTemplateContext } from './legal-texts.js';

/** MSC privacy structure adapted to the Community retention rules, not its AWS deployment. */
export function legalPrivacyText(c: LegalTemplateContext): string {
  const en = c.language === 'en';
  const months = c.participantRetentionMonths ?? 12;
  if (!Number.isInteger(months) || months < 3 || months > 36)
    throw new Error('Invalid participant retention');
  const identity = [c.name, c.address, c.contactEmail]
    .filter(Boolean)
    .join('\n');
  const providers = [
    c.hostingOperator
      ? `${en ? 'Hosting operator' : 'Hosting-/Selbsthosting-Betreiber'}: ${c.hostingOperator}.`
      : en
        ? 'The organiser operates the installation; contact the organiser for information about hosting processors.'
        : 'Die Installation wird vom Veranstalter betrieben; Auskunft über eingesetzte Hosting-Auftragsverarbeiter erteilt der Veranstalter.',
    c.smtpProvider
      ? `${en ? 'Email delivery provider' : 'Mail-/SMTP-Anbieter'}: ${c.smtpProvider}.`
      : en
        ? 'Email delivery uses the mail service configured by the organiser; provider details are available from the organiser.'
        : 'E-Mail-Zustellung erfolgt über den vom Veranstalter eingerichteten Maildienst; Anbieterinformationen erhalten Sie beim Veranstalter.',
    c.imapHost
      ? en
        ? `Ticket email replies are read through the configured IMAP service (${c.imapHost}, mailbox ${c.imapMailbox ?? 'INBOX'}).`
        : `Ticket-Antworten per E-Mail werden über den eingerichteten IMAP-Dienst eingelesen (${c.imapHost}, Postfach ${c.imapMailbox ?? 'INBOX'}).`
      : '',
    c.stripeEnabled
      ? en
        ? 'Online payments are processed through Stripe. Payment and transaction data are transmitted to Stripe as necessary to process the payment. Details on roles, recipients and international transfers must be provided in the organiser’s privacy notice.'
        : 'Online-Zahlungen werden über Stripe abgewickelt. Erforderliche Zahlungs- und Transaktionsdaten werden an Stripe übermittelt. Rollen, Empfänger und gegebenenfalls Drittlandtransfers sind in den Datenschutzhinweisen des Veranstalters zu konkretisieren.'
      : '',
  ]
    .filter(Boolean)
    .join('\n');
  const links = [
    c.imprintUrl && `${en ? 'Legal notice' : 'Impressum'}: ${c.imprintUrl}`,
    c.privacyUrl &&
      `${en ? 'Further privacy information' : 'Weitere Datenschutzhinweise'}: ${c.privacyUrl}`,
  ]
    .filter(Boolean)
    .join('\n');
  return en
    ? `Privacy notice — registration and participant area
1. Controller
${identity}
${links}

2. Purposes and legal bases
We process registration, identity and contact data, vehicle and class details, guardian information for minors, status and process data, documents, payment data and consent evidence to handle registration, participant management, check-in, technical inspection, event communication and accounting. Art. 6(1)(b) GDPR applies to participation, Art. 6(1)(c) to statutory duties and Art. 6(1)(f) to secure and traceable operation and legal claims. Required fields are marked; without them registration may not be processed.

3. Optional processing
Health information requires separate explicit consent under Art. 9(2)(a) GDPR. Media publication requires separate voluntary consent under Art. 6(1)(a). Participant memory is a separate voluntary purpose for reusing your own non-medical profile in later registrations. Optional consents can be withdrawn for future processing; this does not affect processing that was lawful before withdrawal.

4. Recipients and technical operation
Only authorised organiser personnel and service providers who need the data receive access.
${providers}
Only necessary security and storage mechanisms are used; no marketing or tracking cookies are required by the registration form.

5. Retention
Personal registration data are deleted or anonymised ${months} months after the event ends (organisation setting: 3–36 months, default 12). Health data are deleted no later than 14 days after the event ends, independently of other periods. Participant memory, with its own consent, has a default retention of 24 months since last use (configurable); withdrawal deletes the memory data. It contains no health data, passenger data or emergency contacts.
Ticket messages and internal notes are retained with the event’s participant data. Do not send health information through tickets: ticket texts are also delivered by email and are not covered by the separate health-field deletion. Parked, unassigned or failed incoming mail (sender, subject and body), and all inbound processing records, are deleted after 30 days.
The payer evidence is the invoice recipient’s name and postal address captured when the invoice is issued, not a later editable driver profile.
Accounting records and payment references are retained for 10 full calendar years after the year of issue; business financial correspondence for 6 full calendar years after the year of sending. These exceptions do not cover health data or unrelated free text. Existing backups and historical object versions are not rewritten by live deletion. Backups have a separate, limited operator-defined expiry; deletion is reapplied before access is restored after recovery.

6. Rights and contact
You may request access, rectification, erasure, restriction, portability and objection, subject to statutory requirements, and withdraw consent for the future. Contact the controller above. You may complain to a data protection supervisory authority. No automated decision-making including profiling takes place.`
    : `Datenschutzhinweise — Anmeldung und Teilnehmerbereich
1. Verantwortlicher
${identity}
${links}

2. Zwecke und Rechtsgrundlagen
Wir verarbeiten Anmelde-, Identitäts- und Kontaktdaten, Fahrzeug- und Klassendaten, Angaben Sorgeberechtigter bei Minderjährigen, Status- und Prozessdaten, Unterlagen, Zahlungsdaten und Einwilligungsnachweise zur Anmeldung, Teilnehmerverwaltung, Check-in, technischen Abnahme, veranstaltungsbezogenen Kommunikation und Abrechnung. Art. 6 Abs. 1 lit. b DSGVO gilt für die Teilnahmeabwicklung, lit. c für gesetzliche Pflichten und lit. f für den sicheren, nachvollziehbaren Betrieb und Rechtsansprüche. Pflichtfelder sind gekennzeichnet; ohne diese Angaben ist die Anmeldung gegebenenfalls nicht möglich.

3. Freiwillige Verarbeitungen
Gesundheitsdaten benötigen eine gesonderte ausdrückliche Einwilligung nach Art. 9 Abs. 2 lit. a DSGVO. Medienveröffentlichung benötigt eine gesonderte freiwillige Einwilligung nach Art. 6 Abs. 1 lit. a DSGVO. Teilnehmer-Memory ist ein eigener freiwilliger Zweck zur Wiederverwendung eigener nichtmedizinischer Profildaten bei späteren Anmeldungen. Optionale Einwilligungen sind jederzeit für die Zukunft widerrufbar; die Rechtmäßigkeit der bisherigen Verarbeitung bleibt unberührt.

4. Empfänger und technischer Betrieb
Zugriff erhalten nur zuständige Stellen des Veranstalters und erforderliche technische Dienstleister.
${providers}
Das Nennformular benötigt nur technisch notwendige Speicher- und Sicherheitsfunktionen, keine Marketing- oder Tracking-Cookies.

5. Speicherdauer
Personenbezogene Anmeldedaten werden ${months} Monate nach Veranstaltungsende gelöscht oder anonymisiert (Vereinsfrist 3–36 Monate, Standard 12). Gesundheitsdaten werden unabhängig davon spätestens 14 Tage nach Veranstaltungsende gelöscht. Teilnehmer-Memory mit eigener Einwilligung hat standardmäßig eine Frist von 24 Monaten seit letzter Nutzung (konfigurierbar); ein Widerruf löscht die Memory-Daten. Gesundheitsdaten, Beifahrerdaten und Notfallkontakte sind nicht enthalten.
Ticketnachrichten und interne Notizen unterliegen der Teilnehmerfrist der Veranstaltung. Bitte keine Gesundheitsdaten über Tickets senden: Ticket-Texte werden auch per E-Mail versandt und fallen nicht unter die gesonderte Löschung der Gesundheitsfelder. Geparkte, nicht zuordenbare oder fehlerhafte Eingangsmails (Absender, Betreff und Text) sowie alle Eingangsdatensätze werden nach 30 Tagen gelöscht.
Der Zahlernachweis ist der bei Rechnungsausstellung gespeicherte Name und die Postadresse des Rechnungsempfängers, nicht ein später veränderliches Fahrerprofil.
Buchhaltungsbelege und Zahlungsreferenzen werden zehn volle Kalenderjahre nach Ende des Ausstellungsjahrs aufbewahrt, geschäftliche Finanzkorrespondenz sechs volle Kalenderjahre nach Ende des Versandjahrs. Diese Ausnahmen umfassen keine Gesundheitsdaten oder sachfremden Freitexte. Bestehende Backups und historische Objektversionen werden durch die Löschung im laufenden System nicht umgeschrieben. Backups haben eine gesonderte begrenzte, vom Betreiber festgelegte Ablaufzeit; nach Wiederherstellung werden Löschungen vor Freigabe erneut angewendet.

6. Rechte und Kontakt
Sie haben nach Maßgabe der gesetzlichen Voraussetzungen Rechte auf Auskunft, Berichtigung, Löschung, Einschränkung, Datenübertragbarkeit und Widerspruch sowie Widerruf einer Einwilligung für die Zukunft. Anfragen richten Sie an den oben genannten Verantwortlichen. Sie können sich bei einer Datenschutzaufsichtsbehörde beschweren. Eine automatisierte Entscheidungsfindung einschließlich Profiling findet nicht statt.`;
}
