# Eventgebundene Einstellungen: defensives Review (#469)

Stand: Backend #482, UI-Folgeschnitt Draft #483; ergänzt
[ADR 0007](../adr/0007-event-scoped-membership.md). Part of #469, kein Abschluss
des gesamten Issues. Die technische UI-Freigabe ist implementiert; Browser- und
Bildabnahme durch den Lead sind noch offen. Kein Merge oder Deploy.

## Lese- und Schreibprojektion

Event-GET /admin/events/:eventId/registration-form-config liefert unveränderte
Event-Overrides (config), die validierte Vereinsvorgabe (inheritedConfig) und die
wirksame Merge-Projektion (effectiveConfig). Die UI lädt bei gewähltem Event nur
diesen Endpunkt, ohne Vereins-GET oder Fallback bei 403/404. Ohne Event-Auswahl
liest ein Event-Mitglied ebenfalls keine Vereinskonfiguration. Ein expliziter
Vereinseditor bleibt für vereinsweite Mitgliedschaften unverändert verfügbar.
PUT speichert ausschließlich Event-Overrides; ein leeres Objekt erbt wieder.

Die Session liefert die tatsächlichen zentral ermittelten permissions und
eventIds. Die bestehende Shell nutzt diese statt einer zusätzlichen Rollenmatrix;
eventIds bestimmen nur die Darstellung der Vereinsbereiche. Scope-, Rollen- und
Existenzprüfung bleiben serverseitig unverändert maßgeblich. Das Vereinsprofil
wird bei einer Event-Mitgliedschaft nicht zusätzlich angefordert.

Branding-Patches dürfen einzelne Werte enthalten: Die schon bestehende
feldweise Merge-Regel wird damit auch bei der Patch-Validierung abgebildet.
Eine Farbänderung kopiert keine geerbten Objektverweise. Formularfelder,
Änderungsrechte, Farben und Texte zeigen ihren Vererbungszustand am Feld sowie
den Hinweis, dass Änderungen nur diese Veranstaltung betreffen.

## Review-Tabelle

| Kriterium | erfüllt / nicht erfüllt | Datei:Zeile | Fix | Test / offen |
| --- | --- | --- | --- | --- |
| Zentrale, fail-closed Scope-Prüfung | erfüllt | packages/api/src/admin-event-scope.ts:172 | Zentrale Schranke unverändert vor allen Admin-Handlern; keine Frontend-Rollenmatrix ergänzt | Bestehende Rollenmatrix unverändert; zusätzlicher persistenter HTTP-Test |
| Sichtbarkeit aus zentralen Zugriffsdaten | erfüllt | packages/api/src/routes/organization.ts:60; packages/app/src/features/shell/useAdminIdentity.ts:52 | Session liefert echte permissions; Event-Mitgliedschaft wird aus eventIds übernommen, kein Vereinsprofil-GET | organization.test.ts; useAdminIdentity.test.tsx (auch leere Berechtigungen und abgewiesene Session) |
| Vereinsvererbung ohne Vereins-Endpunkt | erfüllt | packages/app/src/features/registration/useRegistrationConfig.ts:62; packages/api/src/routes/registration.ts:67 | Nur Event-Projektion laden; bei Fehler kein Vereins-Fallback, auch ohne Event-Auswahl gesperrt | EventConfigProjection.test.tsx; useRegistrationConfig.cache.test.tsx; event-config-persistence.integration.test.ts mit echter Mitgliedszuordnung |
| Nur Event-Ebene beschreibbar | erfüllt | packages/app/src/features/registration/RegistrationFormScope.tsx:23; packages/app/src/features/appearance/AppearanceSettings.tsx:170; packages/adapter-postgres/src/registration-settings.ts:111 | Vereinsoption ausblenden; Event-Patches und Reset verwenden bestehenden tenant-/eventgebundenen Speicher | RegistrationFormSettings.test.tsx; AppearanceSettings.test.tsx; persistente Vorher-/Nachher-Prüfung von Verein, beiden Events und Audit-Datensatz |
| Fremde Veranstaltung und Vereinsaktionen verweigert | erfüllt | packages/api/src/admin-event-scope.ts:165; packages/api/src/event-config-persistence.integration.test.ts:22 | Keine Ausnahme oder neue Berechtigung; persistenter Event-Grant wird tatsächlich aufgelöst | Bestehende event-config-scope.test.ts unverändert; neuer persistenter HTTP-Test |
| Event-Nachrichtenvorlagen vs. Vereinsvorlagen | erfüllt | packages/app/src/features/messages/EventTemplateSettings.tsx:55; packages/app/src/features/team/AccountSettings.tsx:96 | Eigene Vorlagen über bestehenden Event-Endpunkt; geerbte Vereinsvorlage nur als neue Event-Vorlage speichern, ohne Vereins-ID | EventTemplateSettings.test.tsx; persistenter Test für Vorlagen-IDs verschiedener Events und unveränderte Vereinsvorlage |
| Event-Menü, Scope-Auswahl und feldnahe Hinweise | erfüllt (technisch); Bildabnahme nicht erfüllt | packages/app/src/features/team/settingsIndex.ts:153; packages/app/src/features/registration/RegistrationValueHint.tsx:8; packages/app/src/features/registration/RegistrationChangeRightsSettings.tsx:27 | Formular, Teilnehmerbereich, Event-Vorlagen und Erscheinungsbild öffnen; Vereinsfelder auch aus Suche entfernen; Vererbung aus explizitem Patch, nicht Wertgleichheit ableiten | settingsIndex.test.ts; MobileAccountSettings.test.tsx (Handy/Desktop, Direktlink); shellCommands.test.ts; Lead: Browser-/Bildabnahme offen |
| Automatische Teilnehmermails eventisoliert | nicht erfüllt; bleibt vereinsweit gesperrt | packages/adapter-postgres/src/participant-notification-settings.ts:17; packages/adapter-postgres/src/participant-notification-mail.ts:83; packages/app/src/features/team/AccountSettings.tsx:99 | Persistenz und Mail-Verbraucher lesen ausschließlich Vereinswerte; deshalb kein Event-Schalter und keine Umdeutung als Nachrichtenvorlagen. UI mountet den Vereinseditor nicht; Suchziele ausgeblendet | UI-Test gegen Mounten des Vereinseditors; persistenter HTTP-Test bestätigt Sperre. Offen: Event-Persistenz, Vererbung und Prüfung aller Mail-Verbraucher |
| Erscheinungsbild mit Objektverweisen | nicht erfüllt; bleibt vereinsweit gesperrt | packages/api/src/routes/appearance-assets.ts:25; packages/app/src/features/registration/registrationAssetScope.ts:4; packages/contracts/src/registration-config.ts:202 | Storage kennt nur Vereinsbesitz. Upload vor Storage-Zugriff für Event-Mitglieder sperren; Asset-Steuerungen ausblenden. Geerbte Bilder bleiben lesbar, Farb-Patch enthält keine IDs. Bestehende eigene Event-Bildverweise sperren den Editor statt einer funktionslosen Speicheraktion | appearance-assets.test.ts (keine Storage-Schreibzugriffe); AppearanceSettings.test.tsx; RegistrationFormSettings.test.tsx; registration-branding-patch.test.ts. Offen: Event-Provenienzvertrag vor Upload-/Logo-Freigabe |
| Teilnehmer-Gedächtnis, Module, Zahlungen und vereinsweite Sicherheit | erfüllt (weiter gesperrt) | packages/app/src/features/team/settingsIndex.ts:154; packages/app/src/features/registration/RegistrationFormSettings.tsx:271 | Keine Öffnung; Zahlungseditor im Event-Mitglied-Formular nicht mounten. Sicherheits-, Job- und Modulverträge unverändert | Menü-/Suchtests; vorhandene zentrale Backend-Schranke bleibt maßgeblich |

## Prüfung und Rest-Schnitte

- Gezielte Vitest-Specs: Hook, Session, Formular, Teilnehmerbereich,
  Erscheinungsbild, Event-Vorlagen, Menüs/Suche, API-Session und Asset-Sperre.
- CI-Folgetests: ältere Session-Assertions prüfen nun zusätzlich die vollständigen
  Backend-Berechtigungen; Zahlungs-Fixtures liefern die additive Event-Projektion.
  Fachliche Zahlungs- und Rollenmatrix-Erwartungen bleiben unverändert. Die
  bestehenden Einladungs-Smokes prüfen die vier sichtbaren Event-Bereiche sowie
  Event-Speichern bei unverändertem Verein und Nachbar-Event; Vereins- und
  Fremdveranstaltungs-Sperren bleiben geprüft. Gruppenbeschreibungen nennen bei
  Event-Mitgliedern nur verfügbare Event-Funktionen statt gesperrter Vereinsdaten
  (settingsIndex.ts:39); Desktop-/Handy-Tests sichern dies ab. Lokal kein Browserlauf.
- Persistenter Test: packages/api/src/event-config-persistence.integration.test.ts;
  echte Einladung, Annahme und Mitgliedszuordnung, HTTP-Event-Projektion,
  Schreibziel, unveränderte Nachbar-/Vereinswerte, Audit, Reset und Vorlagen-IDs.
  Lokal in einer eigenen temporären Datenbank des vorhandenen PostgreSQL-Dienstes
  ausgeführt; danach gelöscht. Keine neuen Dienste und keine Migration ergänzt.
- Pre-push führt die regulären Gates aus; Vitest lokal mit der vorhandenen
  NENNBOX_TEST_FILES-Auswahl nur für geänderte Specs. CI behält ihre vollständige
  Auswahl. Public-Exports unverändert; kein neuer Library-Export erforderlich.
- App-CSS +0/-0 Zeilen; Ratchet unverändert (3481 Zeilen). Keine neuen
  Abhängigkeiten, kein Feature-CSS, keine Caddy-/systemd-/Preview-Änderung.
- Kein Browserlauf und keine Screenshots in diesem Schnitt: keine zusätzlichen
  Dienste starten; Gegenüberstellung des Event-Mitglied-Menüs und Bildabnahme
  macht der Lead. Deshalb bleibt der PR Draft und die Produktabnahme offen.
- Vor Abschluss von #469 verbleiben automatische Status-Mails,
  Asset-Provenienz einschließlich Alt-Konfigurationen mit eigenen Bildverweisen
  und die visuelle Abnahme. Bestehende kanonische Rollenrechte werden nicht
  erweitert: Bearbeitung nur, soweit die zentrale Backend-Berechtigung sie erlaubt.
