# Geteiltes Zahlungskonto in den Browser-Specs

Das Zahlungskonto (`/admin/organization/payment-recipient`) gehört der Organisation und ist
im Projekt `shared-data` für alle parallelen Specs dasselbe.

- **Schreiben per UI (Einrichten-Formular):** `event-setup.spec.ts` (setzt Anschrift, liest sie
  am Ende zurück), `event-setup-languages.spec.ts` (speichert das Einrichten-Formular, das
  das Konto vorbefüllt zeigt), `onboarding-live.spec.ts`.
- **Schreiben per API, nur wenn noch kein Konto existiert:** `ensurePaymentRecipient`
  (`e2e/support/payment-recipient.ts`), genutzt u. a. von `tickets.smoke`,
  `payments-event-settings`, `form-configuration`, `distinct-participants`,
  `driver-portal.smoke`, `form-settings-layout`, `waiver-mode` und den Fixtures
  `entry-list`, `participant-mail-link`, `deletion-fixture`.
- **Eigene Organisation:** `event-archive.destructive.spec.ts`.

Ursache von #392: Das Einrichten-Formular schrieb das beim Öffnen geladene Konto beim Speichern
immer zurück. Hatte eine parallele Spec die Anschrift inzwischen gesetzt, überschrieb der
veraltete Stand sie mit leer. Seitdem wird das Konto nur gespeichert, wenn es im Formular
geändert wurde (`recipientChange.ts`).
