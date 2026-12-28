# Verwaltung: Profil und Einstellungen

Teil 1 von #356, #357, #360 und #361 übernimmt die am 21.12.2026 freigegebenen Verwaltungsinhalte. Seitenleiste, Kopfzeile und bestehende UI-Tokens bleiben erhalten; lediglich der Seitenleistenlink Einstellungen entfällt. Einstellungen sind weiterhin über das Profil und die Suche erreichbar.

## Abnahmeumfang

- Profil: Konto (Name/Sprache), Passkeys/Passwort, Geräte, Veranstaltungswechsel, Team, Einstellungen, Hilfe, optionaler Support und Abmelden.
- Desktop: verankertes Dropdown auf neutralem Hintergrund, kein getönter Seiten-Overlay. Mobil: bestehendes Konto-Sheet.
- Einstellungen: gruppierte Übersicht, nachvollziehbare Zustände und gemeinsamer Feld-/Suchindex mit direkten Einstiegen in bestehende Editoren.
- Zahlungsarten: Kasse vor Ort neben Überweisung und Onlinezahlung; Druckkonfiguration in Einstellungen, Drucken bleibt in der Nennungsliste.
- Übersicht: ausschließlich lokalisierte persönliche Begrüßung; ohne Namen nur Hallo beziehungsweise Hello.

Nennungsdetails und Tickets gehören nicht zu diesem Teil. Die vollständige Browser-Suite läuft in CI; lokale Browserprüfungen sind auf die geänderten Abläufe beschränkt.

## Umsetzung und Navigation

Der vorhandene Desktop-Avatar bleibt unten in der Seitenleiste: Seine Verlegung nach oben rechts würde die ausdrücklich unveränderliche Kopfzeile verändern. Das Dropdown ist daran verankert, neutral und ohne Overlay. Das mobile Konto-Sheet bleibt bestehen. Alle bisherigen Einstellungseditoren sind über Übersicht und Suche erreichbar; `#settings/<abschnitt>/<kodiertes-feld>` behält die aktive Veranstaltung bei. Alte Rechtstextlinks bleiben gültig. Eigene Formularfelder werden aus der tatsächlichen Konfiguration in beide Suchen aufgenommen.

Zustände werden aus vorhandenen Vereins-, Veranstaltungs- und Formulardaten abgeleitet. Nicht geladene oder nicht vollständig überprüfbare Bereiche heißen „Prüfung offen“ oder „Nicht geprüft“, niemals unbelegt „Eingerichtet“. Kasse vor Ort verwendet unverändert `payments.onSite` (fehlend bedeutet aus); Druck bietet nur vorhandene Haftverzicht- und Stempelkartenoptionen. Die Sicherheitsbestätigung gilt systemseitig fünf Minuten und wird nicht als editierbare Einstellung ausgegeben.

Seit #378 aktiviert `SUPPORT_EMAIL` den Support ausschließlich bei `deploymentMode=cloud`; ohne Adresse sind Formular und Menüeintrag aus. Community bietet stattdessen vier konfigurierbare Hilfe-Links und sperrt Formular sowie Versand auch bei vorhandener Supportkonfiguration. Versand erfolgt nur für aktive Mitglieder an diese konfigurierte Adresse über die bestehende transaktionale Outbox. Reply-To ist ausschließlich die verifizierte Kontoadresse; das Formular lässt keinen frei wählbaren Absender zu. Kontoänderungen verwenden ausschließlich die eigene eingebaute Sitzung.

## Hilfe-Links (#378)

Der Owner-Entscheid vom 25.12. ersetzt nur den Hilfeabschnitt: Dokumentation, Fehler melden, Repository und Changelog/Releases als echte HTTP(S)-Links mit neuem Tab und `noopener`. Die Verwaltungsoptik, der Desktop-Anker und die übrigen Handy-Sheet-Zeilen bleiben unverändert. Community zeigt keinen Support; Cloud behält den konfigurationsabhängigen Supporteintrag zusätzlich. Links kommen über den bestehenden Runtime-Bootstrap; Zielüberschreibungen sind in der Self-Hosting-Konfigurationsreferenz dokumentiert.

Fachlich begründete Teständerungen: Die Desktop-/Handy-Inventare ersetzen einen Hilfe-Dialog-Befehl durch vier Links. Bestehende Support-Versandtests und ausschließlich der Supportfall der Rollenmatrix verwenden nun explizit Cloud-Kontexte; neue Community-Tests beweisen Ablehnung trotz aktivierter Supportkonfiguration. Die Status- und Schreibschutzassertions der Rollenmatrix bleiben unverändert streng (kein akzeptierter 500/503 als Berechtigungsnachweis). Der gezielte Browserfall ersetzt den alten Hilfe-Dialog-Test bei 1440/390 und prüft Ziel, neuen Tab und Funktion aller vier Links. Alle Konto-/Sicherheits-/Verwaltungsassertions bleiben erhalten.

## Begründete Testanpassungen

- AppShell: ausschließlich die entfallene Einstellungsgruppe der Seitenleiste.
- MobileAccountSettings/Sheet: die abgenommenen Gruppen und zusätzlichen funktionalen Profileinstiege; bestehende Editoren behalten ihre Unterseitennavigation.
- MobileEntryList/PrintDocuments: Druckkonfiguration ist kein Listenmenü/Dialog mehr; Drucken bleibt unverändert.
- shellCommands: bestehende Befehle plus gemeinsamer vollständiger Einstellungsindex und dessen Deep-Links.
- E2E club-settings, documents-ui, event-setup, form-configuration, team-lifecycle, workflow-designer und support/admin-session: Seitenleisten-/Registerselektoren durch Profilmenü und Übersichtskarten ersetzen; fachliche Assertions bleiben bestehen.
- E2E passkeys, passwords und staff-step-up: Sicherheit und Geräte werden über die direkten Profileinstiege geöffnet. support/phone und support/settings bündeln diese Desktop-/Handywege.

## Verifikation und visuelle Grenzen

Eigene Vorher-/Nachherbilder liegen unter `~/Developer/msc/review/admin-1/{before,after}-{uebersicht,profil,einstellungen,zahlungsarten}-{1440,390}.png`; zusätzlich `after-druck-{1440,390}.png`. Freigegebene HTMLs wurden selbst gerendert und als Bilder geprüft. Der vorhandene Seitenrahmen bleibt erhalten; der bisher auf die letzte Gruppe angewandte Auto-Abstand musste für die nun einzige Navigationsgruppe ausgeschlossen werden, damit diese nicht nach unten wandert. Keine funktionslosen neuen Controls.

Bewusste Unterschiede zu den statischen Entwürfen: Avatar bleibt an der vorhandenen Desktopposition; kein farbiger Dropdown-Overlay. Bestehende echte Zahlungs-/Druckoptionen statt erfundener Drucker-/Papier-/Logoschalter. Ungeprüfte Bereiche erhalten ehrliche Status. Der mobile Status steht in der bestehenden Listen-Metazeile. Der Gruß belegt die vorhandene freie Zeile und ordnet keine Übersichtsblöcke um.

Der echte Browserlauf fand die fehlende lokale `/auth/profile`-Weiterleitung und den fehlenden Support-Template-Schlüssel im PostgreSQL-Constraint; beide sind korrigiert (Migration 0092). Zahlungsänderungen behalten ausdrücklich die bestehende Folgenbestätigung. Echter Supportversand über Outbox/Worker/Mailpit einschließlich verifizierter Reply-To-Adresse sowie ausgeblendete deaktivierte Capability sind geprüft.

Zusätzliche begründete Inventaranpassungen: Die Rollenmatrix prüft den neuen Supportschreibendpunkt mit Lese-/Mitgliedsberechtigung. Der Layer-Test erlaubt das neue Menü nur auf der bestehenden Popover-Ebene. Der Shared-Data-Schutz erkennt eigene Kontoprofilmutationen als destruktiven Testtyp. AdminApplication nutzt ein wirklich kompaktes Gerätefixture und prüft weiterhin vier Hauptziele ohne Workflow. EntryRoleVisibility erwartet den entfernten Einstellungslink bei keiner Rolle; Berechtigungen selbst bleiben unverändert.

Lokale Abschlussabnahme: 175 fokussierte UI-Unit-Tests; zusätzlich die reparierten Gate-Dateien und neue Suchregressionen. Vier gezielte echte Browserfälle bestehen (1440/390: sämtliche Einstellungseditoren und Suchsprünge, Kasse/Druck speichern und neu laden; eigenes Konto/Sprache/Begrüßung; Support-Capability und Hilfe/Geräte). Vollständiger Build einschließlich Self-hosted-Fontprüfung besteht. Ausgewählte Rahmenausschnitte der Übersicht sind pixelidentisch vor/nach der Änderung: Desktop Logo/Suche, primäre Navigation und Kopf, mobil der bestehende Veranstaltungs-/Titelbereich. Die einzig entfernte Seitenleistenfläche ist der Einstellungslink.

CI-Abschlusskorrektur: Die volle Community-Suite fand zwei übersehene Wege. Das Druck-Fixture bindet nun den echten separaten Einstellungseditor für Schreibberechtigte ein; PDF-/Filter-/Download-/Receipt- und Read-only-Erwartungen bleiben unverändert, ebenso die gespeicherten Text-/Stations-/Felddaten. Nur der entfernte Listenmenü-/Dialog-Einstieg wird durch den neuen Editor samt Erfolgsmeldung ersetzt; zusätzlich wird die Abwesenheit des alten Menübefehls geprüft. Die echte Shell-Navigation zum Editor bleibt durch die Profil-/Einstellungsabnahme abgedeckt.

Der unveränderte Passkey-Lifecycle reproduzierte einen Produktfehler: React reicht native Close-/Cancel-Ereignisse verschachtelter Sheets an den äußeren Dialog weiter (insbesondere beim StrictMode-Effekt-Cleanup). Der äußere Dialog behandelt jetzt ausschließlich eigene Ereignisse. Eine neue UI-Regression prüft beide Kindereignisse und beide eigenen Ereignisse; ohne den Fix ist sie rot. Die Passkey-Spec und ihre Sicherheits-/Bestätigungsassertions werden nicht geändert.

Erneuter gezielter Abschlussnachweis mit aktuellem UI-Build: alle vier Profil-/Einstellungsabnahmen, der unveränderte vollständige Passkey-Lifecycle und alle drei Druck-Spec-Fälle bestehen. Die 17 fokussierten UI-Tests für Dialog/Sheet/Druckeditor bestehen ebenfalls. Zusätzliche Suchbilder mit „Kasse“ ergänzen die Vorher-/Nachherbilder bei 1440/390. Vorher besitzt die Einstellungsseite keine Suche; die entsprechenden Vorher-Einstellungsbilder dokumentieren diesen Zustand.
