# Erscheinungsbild: Daten und Uploads

Teil 1 von #435 ergänzt die bestehende Branding-Konfiguration um
`iconObjectId` (UUID oder null). Alte Konfigurationen werden beim Lesen auf
null normalisiert; es ist keine Datenmigration erforderlich. Vereinsstandard,
Veranstaltungsabweichung und Zurücksetzen verwenden weiterhin die bestehenden
Registration-Form-Config-Repositories samt Audit. Branding wird wie bisher als
Block überschrieben; ein fehlender Veranstaltungsblock erbt den Vereinsstandard.

## Upload und Auslieferung

- Verein: POST /admin/organization/registration-assets, organization:update.
- Veranstaltung: POST /admin/events/:eventId/registration-assets, event:write;
  die Veranstaltung muss im authentifizierten Mandanten existieren.
- Multipart: kind=icon, file als quadratisches PNG, 32–1024 Pixel, maximal 1 MB.
  Für ein scharfes Installationssymbol sind mindestens 192 Pixel empfohlen.
- SVG bleibt bei Logos ausschließlich über die bestehende Geometrie-Sanitierung
  zulässig. Icons akzeptieren bewusst nur PNG: keine Skripte oder externen
  Ressourcen. PNG-Abmessungen werden vor der Dekodierung begrenzt, CRC und
  Bildinhalt dekodiert und das Bild ohne Metadaten neu kodiert.
- Die Object-ID gehört zur serverseitig bestimmten Organisation. Öffentlich
  werden nur Bilder ausgeliefert, auf die die angefragte Veranstaltung verweist;
  Content-Type, nosniff und eine Sandbox-CSP bleiben gesetzt.
- Keine E-Mail-/PDF-Individualisierung, keine zusätzlichen personenbezogenen
  Daten und kein neuer Cache für Teilnehmerdaten.

## Defensives Sicherheits- und Datenschutzreview (Teil 1)

| Anforderung | Ergebnis und Beleg | Schutztest |
| --- | --- | --- |
| Nur Schreibrollen | Erfüllt: routes/appearance-assets.ts:19–23 prüft organization:update bzw. event:write vor dem Dateizugriff. | appearance-assets.test.ts: read-only; role-write-permissions.test.ts: Rollenmatrix |
| Mandanten-/Veranstaltungsbindung | Erfüllt: routes/appearance-assets.ts:25–32 und :54–57 verwenden ausschließlich den authentifizierten Kontext. | appearance-assets.test.ts: foreign event; appearance-branding.integration.test.ts: fremdes Event lesen/schreiben |
| Nicht ausführbare Icons | Erfüllt: appearance-icon.ts:6–23 prüft MIME, Signatur, Maße, CRC und dekodiert/kodiert PNG neu; SVG-Icons werden abgelehnt. | appearance-icon.test.ts: MIME, Größen, Korruption, angehängte Inhalte |
| Keine beliebigen öffentlichen Objekte | Erfüllt: routes/appearance-assets.ts:83–116 prüft Mandant und Referenz und setzt nosniff/Sandbox. | appearance-assets.test.ts: nicht referenziert, fremder Mandant, erlaubter Abruf |
| Bestehende Daten und Audit | Erfüllt: contracts/src/registration-config.ts:15 normalisiert Altbestand; vorhandenes JSON-Repository bleibt unverändert. | appearance-branding.test.ts; appearance-branding.integration.test.ts: Speicherung/Audit/Vererbung |
| Neue personenbezogene Daten / E-Mail-/PDF-Branding | Erfüllt: keine zusätzlichen Personenfelder oder Änderungen an Mail-/PDF-Erzeugern. | Diff-Review; bestehende Mail-/PDF-Tests in CI |
| Sichtbare Seite, Preview, Browserwirkung | Nicht erfüllt in Teil 1; Gegenstand des separaten UI-PRs. | Browser-/Component-Specs folgen mit Teil 2 |

Datei-/Zeilenangaben der Routen beziehen sich auf packages/api/src; die Icon-
Validierung liegt ebenfalls dort. Die Speicherprüfung prüft tatsächliche
PostgreSQL-Tenantfilter, nicht nur einen UI-Scope.

## Einstellungsseite (Teil 2)

Die Seite /app/events/<slug>/settings/appearance liegt unter Verein & Team.
Sie bearbeitet die bestehenden Vereinswerte oder gezielte Veranstaltungsabweichungen,
mit Schreibrecht pro Geltungsbereich; Leser sehen deaktivierte Felder. Zurücksetzen
entfernt nur branding und welcomeText aus der Veranstaltungsabweichung. Andere
Formulareinstellungen bleiben erhalten. Formular und Einrichtungsassistent verlinken
denselben Editor. Die Logo-/Farbauswahl des ausdrücklich lokalen Onboarding-Prototyps
bleibt davon getrennt und verweist auf den echten Editor.

Die Vorschau nutzt BrandPreview aus packages/ui, keine Feature-Styles. Rasterbilder
können nach erfolgreicher Serverprüfung lokal als Blob dargestellt werden; SVGs
erscheinen erst über die gespeicherte, serverseitig bereinigte Asset-Auslieferung.
Kontrastwarnungen sperren Speichern nicht; deriveAccessibleBrandColors bestimmt die
lesbaren Darstellungstöne. Die Überschriftenschrift ist vertragsgemäß fest Archivo.

Runtime-Bootstrap löst auf öffentlichen Veranstaltungsseiten per event-Query dieselben
Werte auf. Teilnehmerkopf und Tab-Icon verwenden die effektiven Werte und ausschließlich
veranstaltungsreferenzierte Bilder. Ohne gültige öffentliche Veranstaltung werden
keine Object-IDs als Asset-URLs veröffentlicht. E-Mails/PDFs bleiben unverändert neutral.
Das installierte PWA-Manifest bleibt bis zur gesonderten dynamischen Manifest-Anbindung
neutral; der Upload allein ändert keine Installation.

## Prüfung

Contract: appearance-branding.test.ts (Altbestand, Vererbung, Referenzen).
API: appearance-icon.test.ts und appearance-assets.test.ts (Dekodierung,
Dateigrenzen, Schreibrechte, mandanten-/veranstaltungsgebundene Auslieferung).
Datenbank: appearance-branding.integration.test.ts (Persistenz, Audit,
Mandantentrennung und Rückkehr zur Vererbung).
