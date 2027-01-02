# Artefakt-Audit (#509 Schritt A)

Muster (DE, Demodaten: Historischer Bergpreis 2027, Paul Hagedorn, M4 bis 250, Nr. 169, 95,00 €) aus den echten Renderern, ohne Stack.

Erzeugen: `npx tsx scripts/audit-artifacts/run.ts` (HTML/PDF hier), `npx tsx scripts/audit-artifacts/images.ts` (PNG, Mails 600 px hell/dunkel, PDFs 80 dpi seitenweise), `python3 scripts/audit-artifacts/sheets.py <dir>` (Kontaktbögen, 6 je Bogen).
Bilder und Kontaktbögen liegen außerhalb des Repos: `~/Developer/msc/review/artifact-audit/`.

Hinweis: Im Layout bestimmt `mail-layout.ts` alle Mails gemeinsam; Mängel dort gelten für alle Mails (siehe `findings.md`, Abschnitt Gemeinsam).

## Stücke (32)

| # | Art | Name | Datei | Erzeuger | Betreff / Seiten |
|---|---|---|---|---|---|
| 1 | mail | participant-memory-link | `mails/participant-memory-link.html` | `worker/src/mail.ts + mail-layout.ts` | Deine gespeicherten Nenndaten |
| 2 | mail | participant-memory-delete | `mails/participant-memory-delete.html` | `worker/src/mail.ts + mail-layout.ts` | Gespeicherte Nenndaten löschen |
| 3 | mail | team-invitation | `mails/team-invitation.html` | `worker/src/mail.ts + mail-layout.ts` | Petra Vogel lädt dich zu MSC Bergland e. V. bei NENNBOX ein |
| 4 | mail | verification | `mails/verification.html` | `worker/src/mail.ts + mail-layout.ts` | Bitte bestätige deine E-Mail-Adresse |
| 5 | mail | registration-resume | `mails/registration-resume.html` | `worker/src/mail.ts + mail-layout.ts` | Setze deine Nennung fort |
| 6 | mail | entry-received | `mails/entry-received.html` | `worker/src/mail.ts + mail-layout.ts` | Nennung eingegangen: Historischer Bergpreis 2027 |
| 7 | mail | payment-received | `mails/payment-received.html` | `worker/src/mail.ts + mail-layout.ts` | Zahlung eingegangen: Historischer Bergpreis 2027 |
| 8 | mail | accepted | `mails/accepted.html` | `worker/src/mail.ts + mail-layout.ts` | Deine Nennung ist zugelassen: Historischer Bergpreis 2027 |
| 9 | mail | refund | `mails/refund.html` | `worker/src/mail.ts + mail-layout.ts` | Rückerstattung: Historischer Bergpreis 2027 |
| 10 | mail | document-rejected | `mails/document-rejected.html` | `worker/src/mail.ts + mail-layout.ts` | Unterlage abgelehnt: Historischer Bergpreis 2027 |
| 11 | mail | waitlist-promoted | `mails/waitlist-promoted.html` | `worker/src/mail.ts + mail-layout.ts` | Platz von der Warteliste angeboten: Historischer Bergpreis 2027 |
| 12 | mail | payment-reminder-1 | `mails/payment-reminder-1.html` | `worker/src/mail.ts + mail-layout.ts` | Zahlungserinnerung: Historischer Bergpreis 2027 |
| 13 | mail | payment-reminder-2 | `mails/payment-reminder-2.html` | `worker/src/mail.ts + mail-layout.ts` | Zweite Zahlungserinnerung: Historischer Bergpreis 2027 |
| 14 | mail | payment-methods-changed | `mails/payment-methods-changed.html` | `worker/src/mail.ts + mail-layout.ts` | Zahlungsinformationen geändert: Historischer Bergpreis 2027 |
| 15 | mail | rejected | `mails/rejected.html` | `worker/src/mail.ts + mail-layout.ts` | Nennung abgelehnt: Historischer Bergpreis 2027 |
| 16 | mail | status-change | `mails/status-change.html` | `worker/src/mail.ts + mail-layout.ts` | Neuer Nennungsstatus: Historischer Bergpreis 2027 |
| 17 | mail | message-campaign | `mails/message-campaign.html` | `worker/src/mail.ts + mail-layout.ts` | Wichtige Hinweise zum Fahrerlager |
| 18 | mail | support-request | `mails/support-request.html` | `worker/src/mail.ts + mail-layout.ts` | Wichtige Hinweise zum Fahrerlager |
| 19 | mail | ticket-message | `mails/ticket-message.html` | `worker/src/mail.ts + mail-layout.ts` | Wichtige Hinweise zum Fahrerlager |
| 20 | mail | passenger-link | `mails/passenger-link.html` | `worker/src/mail.ts + mail-layout.ts` | Deine Daten als Beifahrer: Historischer Bergpreis 2027 |
| 21 | mail | driver-portal-link | `mails/driver-portal-link.html` | `worker/src/mail.ts + mail-layout.ts` | Deine Nennung: Historischer Bergpreis 2027 |
| 22 | mail | driver-portal-stepup | `mails/driver-portal-stepup.html` | `worker/src/mail.ts + mail-layout.ts` | Dein Bestätigungscode: Historischer Bergpreis 2027 |
| 23 | mail | driver-portal-email-change | `mails/driver-portal-email-change.html` | `worker/src/mail.ts + mail-layout.ts` | Neue E-Mail-Adresse bestätigen: Historischer Bergpreis 2027 |
| 24 | mail | driver-portal-email-changed | `mails/driver-portal-email-changed.html` | `worker/src/mail.ts + mail-layout.ts` | E-Mail-Adresse geändert: Historischer Bergpreis 2027 |
| 25 | mail | driver-portal-challenge-lock | `mails/driver-portal-challenge-lock.html` | `worker/src/mail.ts + mail-layout.ts` | Mehrere falsche Sicherheitsabfragen zu deiner Nennung: Historischer Bergpreis 2027 |
| 26 | mail | change-request-decided | `mails/change-request-decided.html` | `worker/src/mail.ts + mail-layout.ts` | Deine Änderung wurde genehmigt: Historischer Bergpreis 2027 |
| 27 | pdf | nennbestaetigung | `pdfs/nennbestaetigung.pdf` | `packages/artifacts/src/pdf.ts` | 1 Seite(n) |
| 28 | pdf | zahlungsbeleg | `pdfs/zahlungsbeleg.pdf` | `packages/artifacts/src/payment-receipt.ts` | 1 Seite(n) |
| 29 | pdf | rueckzahlungsbeleg | `pdfs/rueckzahlungsbeleg.pdf` | `packages/artifacts/src/payment-receipt.ts` | 1 Seite(n) |
| 30 | pdf | kassenabschluss | `pdfs/kassenabschluss.pdf` | `packages/artifacts/src/cash-report.ts` | 1 Seite(n) |
| 31 | pdf | haftverzicht | `pdfs/haftverzicht.pdf` | `packages/artifacts/src/print-documents.ts` | 4 Seite(n) |
| 32 | pdf | stempelkarten | `pdfs/stempelkarten.pdf` | `packages/artifacts/src/print-stamp-cards.ts` | 1 Seite(n) |
