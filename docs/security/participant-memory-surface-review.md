# Teilnehmer-Gedächtnis · Schnitt B / Teilnehmer-Oberfläche

PR #412, Part of #401; baut als eigener gestapelter PR auf API-PR #410 auf. Nicht mergen.
Backend #245 bleibt bestehen; [API-Prüfung](participant-memory-ui-review.md) gilt
weiter. Bestehende Sicherheits-Tests und Erwartungen sind unverändert.

## Bedienweg und Funktionsumfang

- Nach erfolgreicher E-Mail-Bestätigung gibt es einen neutralen Einstieg; ebenso
  unter Teilnehmerbereich → Einstellungen → „Gespeicherte Angaben öffnen“.
  Erst der ausdrückliche Klick liest das Gedächtnis. Seitenwechsel alleine
  verursachen keine zusätzlichen Requests (bestehende Navigationserwartung).
- Gedächtnis und Nenngruppe behalten getrennte Berechtigungen/Cookies. Ein eigener
  persönlicher Mail-Link öffnet den freiwilligen Zweck. Die Versandantwort ist
  gleich für bekannte, unbekannte und gemeinsam verwendete Adressen. Keine
  Personenauswahl, kein Bekanntheits- oder Shared-Hinweis.
- /participant-memory und /participant-memory/delete verarbeiten vorhandene
  Fragment-Links. Bearer verschwinden aus der History; Löschen verlangt einen
  ausdrücklichen Klick. Ungültige neue Links zeigen niemals Daten einer älteren
  bestehenden Sitzung. Technische Linkfehler haben einen funktionierenden Retry.
- Vorschau pro tatsächlich übernehmbarem Feld, einzeln abwählbar, kein automatisches
  Take. Übernahme führt in das existierende bearbeitbare Nennformular mit
  „Übernommen – bitte prüfen“. E-Mail, Klasse, Startnummer, Beifahrer, Gesundheit
  und alle bisherigen Einwilligungen werden nicht vorbelegt. Flüchtiger React-
  Entwurf; keine neue Browser-Dauerablage. Maximal acht Fahrzeuge wie im Formular.
- „Meine Fahrzeuge“ bietet bei offenem Ziel-Event eine echte Fahrzeugauswahl; ohne
  nutzbares Ziel wird kein wirkungsloser Auswahlknopf angezeigt. Einwilligung ist
  initial ungecheckt und sendet exakt die angezeigte aktuelle Wortlautversion.
  Widerruf/Löschen bleibt ereignisunabhängig erreichbar.
- Gültige Unterlagen sind nur an eine ausdrücklich gewählte eigene bestätigte
  Zielnennung anhängbar; der Server prüft erneut. Ohne Ziel-ID keine Datei-
  Auswahlknöpfe. VIN, Fahrzeugart und Lizenzablauf werden nicht als Auswahl
  angeboten, weil das bestehende Formular sie nicht übernimmt.

## Defensive Prüfung

Dateien ohne Präfix liegen unter packages/app/src/features/participant-memory.

| Anforderung | Ergebnis / Datei:Zeile | Fix / Test |
| --- | --- | --- |
| Strikt je Organisation | erfüllt auf A-Basis; memoryApi.ts:13, App.tsx:149 | Nur same-origin/no-store, kein frei wählbarer Mandant; unveränderte API-/Adaptergrenzen und neue Zwei-Org-Integrationstests aus #410. |
| Geteilte Mail: kein Angebot/kein Bekanntheitshinweis | erfüllt; MemoryAccess.tsx:5/29, useMemoryLink.ts:22 | Gleiche neutrale Linkanforderung, niemals Shared-Text/Personenauswahl. Neue UI-Tests für unbekannt/geteilt und ungültigen Link mit alter Session; API-/DB-Scope aus A. |
| Eigener Zweck, Einwilligung, keine Gesundheitsdaten | erfüllt; MemorySettings.tsx:63/188, memoryDraft.ts:11, memoryLabels.ts:25 | Ungecheckte Zustimmung und exakte aktuelle Version; explizite Allowlist ohne Gesundheit/Dritte/alte Consents. Tests für Wortlautwechsel und sichere Übernahme; Realbrowser prüft ungecheckte Zustimmung. |
| Vollständiges Löschen | erfüllt auf A-Basis; MemorySettings.tsx:63/235, ParticipantMemoryPage.tsx:168 | Rückfrage und reale Widerrufs-/Lösch-API, keine vorgetäuschte Erfolgsmeldung bei Fehler. UI-Fehlertest, A-DB-Test und Realbrowser: vier Kopientabellen leer; bestätigte Nennung bleibt. |
| Standard AUS, nur Verein aktiviert | erfüllt im bestehenden Backend; MemorySettings.tsx:85 | Kein Teilnehmer-Enable. Neue Oberfläche ändert keine Vereinskonfiguration. Off-by-default/No-Consent in #410; Vereinssteuerungsoberfläche bleibt Schnitt C. |
| Aufbewahrung 3–36 Monate, Standard 12 | **nicht erfüllt / C offen**; MemorySettings.tsx:177, packages/core/src/participant-memory.ts:11 | Oberfläche zeigt echte serverseitige Tage, keine falsche 12-Monats-Zusage. Bestand 365–1095 Tage/730 Standard unverändert. Keine Schutz-Erwartung geändert. |
| Audit-Protokoll | erfüllt auf A-Basis; MemorySettings.tsx:69 | Bestehende consent/revoke/delete-Routen mit Version/Hash/Endgrund; A-Integration prüft Nachweis ohne Klartextadresse. Einstellungsverlauf bleibt C. |

## Entwurfsabgleich und Restdifferenzen

Je Ansicht genau eine JPEG-Montage unter dem externen Review-Verzeichnis
review/f401: gedaechtnis-angebot-vergleich.jpg und
gedaechtnis-teilnehmer-vergleich.jpg. Jeweils 1200 px, links freigegebener Entwurf,
rechts echte Anwendung mit 1440/390 px. Insgesamt vier Bilder direkt angesehen
(zwei Entwürfe plus diese zwei Montagen); kein weiteres Bildreview.

Sichtbare, bewusste Unterschiede:

1. Reale Vereins-/Event-/Teilnehmer-/Fahrzeugdaten statt Entwurfsbeispielen; kein
   erfundenes Clublogo, Fahrzeugjahr oder Hubraum ohne API-Daten. Eigenständige
   Memory-Seite hat keine falsche Portal-Hauptnavigation, sondern Kontextlink.
2. Entwurfs-Zustandsmatrizen sind keine gleichzeitigen Produktinhalte. Angebot,
   Formular, Verwaltung und Löschdialog erscheinen nacheinander; echte leere,
   Lade-, Fehler- und Gelöschtzustände ersetzen statische Studien.
3. Keine zusätzliche „Vorschau ansehen“-Schaltfläche: die echte Einzelvorschau
   ist unmittelbar sichtbar. Feld- statt zusammengefasster Gruppenwahl ergibt
   mehr Höhe und echte individuelle Kontrolle. Bei 390 px ohne Querüberlauf.
4. Kein Entwurfstext „Gemeinsam genutzte E-Mail-Adresse“: die harte neutrale
   Antwortanforderung hat Vorrang. Getrennte persönliche Memory-Mail erforderlich,
   keine stillschweigende Berechtigungserweiterung vom Gruppenportal.
5. Dokumentknöpfe nur bei tatsächlichem bestätigtem Ziel, keine wirkungslose
   PDF-Vorschau ohne sicheren Datei-Endpunkt. Auswahl für neues Formular blendet
   nicht übernehmbare Formularfelder und Drittdaten aus.
6. „Für neue Nennung auswählen“ nur mit nutzbarem Ziel-Event; ohne Ziel reiner
   Fahrzeugbestand. Einmalige Einwilligung statt erneutem Schein-Speichern bei
   bereits erteilter Zustimmung. Löschrückfrage ist ein echter Dialog.
7. Tatsächlicher Einwilligungswortlaut/Frist aus dem Backend (derzeit 730 Tage
   Standard), nicht die noch offene 3–36/12-Vorgabe. Kein erfundenes Ablaufdatum.
8. Der Bildabgleich fand fehlende Hauptaktions-Vordergrundtokens auf der neuen
   eigenständigen Seite. Vorhandene passengerBrandStyle-Kontrasttokens werden
   wiederverwendet; finale Browserprüfung misst weißen Text auf dunkler Fläche.

Funktionslose Controls: keine; nicht verfügbare Aktionen werden nicht dargestellt.
Lead-Bildabnahme und Schnitt C bleiben ausdrücklich offen; kein Pixelgleichheits-
oder vollständiger #401-Abschlussanspruch.

## Prüfungen

Gezielte neue UI-Tests plus unveränderte betroffene Portal-/Formularspecs; Lint,
Typecheck, Boundaries und Produktionsbuild. CSS-Ratchet App-Zeilen 3578 → 3578,
Delta 0; keine App-CSS-Änderung und keine neue Ausnahme. Neue Bibliotheksbausteine:
ParticipantMemoryGrid, ParticipantMemoryFields, ParticipantMemoryVehicle, jeweils
mit Tests und interaktivem Katalogeintrag in GalleryParticipant.

Realbrowser über isolated-smoke.sh nur mit participant-memory.destructive.spec.ts
mit --project=destructive --no-deps und Lane-Sperre: echte Registrierung,
Mail-Bestätigung, persönliche Memory-Mail,
eigene Zustimmung, Feldabwählen, Übernahme, Fahrzeugauswahl, Löschung/DB-Nachweis.
Final 1/1 grün; zusätzlich 81/81 gezielte Unit-Tests, Produktionsbuild und
Self-hosted-font-Gate grün. Finale Montagen nach Tokenkorrektur und tatsächlicher
Fahrzeugauswahl aus dem grünen Lauf erneuert; wegen Bildbudget nicht erneut
angesehen, Hauptaktionsfarbe und Querüberlauf im Browser gemessen.

Keine API-Mocks. Anfangsfehler der **neuen** Spec (fehlendes Warten auf Portal-
Redemption, zu breite Rücksetz-Payload, nicht hinterlegtes Telefon) wurden anhand
der Trace korrigiert, keine bestehenden Erwartungen angepasst, keine Flake-Retry-
Behauptung. Organisationsschalter nur im serialisierten destructive-Projekt.
Beim ersten Aufruf des destructive-Projekts ohne --no-deps startete Playwright
unbeabsichtigt das abhängige shared-data-Projekt (114 angekündigte Tests, kein
vollständiger Lauf). Der Lauf endete durch das gemeinsame Speicherlimit während
eines parallelen Builds. Eigene Container/Prozesse bereinigt; final ausschließlich
die neue Spec mit --project=destructive --no-deps, ohne parallelen Build.
Lokale Browserstarts insgesamt fünf: zwei neue Spec-Fehler, ein grüner Lauf,
ein Ressourcen-/Abhängigkeitsabbruch, ein final grüner Einzeltest.

Offen: Schnitt C, neuer Friststandard, Vereinssteuerungs-/Admin-Löschoberfläche
und Einstellungsverlauf; keine neuen Outbox-Fristen. #401/#246 bleiben offen.

## Lead-Korrekturen 29.12. (#412)

- Runtime-Vereinsname und -logo im Gedächtnis-Header; NENNBOX nur als
  Namensfallback ohne Vereinsnamen. Der Runtime-Vertrag liest den Namen aus
  den gespeicherten Vereinsdaten, nicht aus einem statischen Seitenlabel.
- Vorschau als Gruppen Name, Anschrift, Telefon, Lizenz und Fahrzeug. Ein
  Gruppenschalter sowie aufgeklappte Einzelfelder steuern dieselbe Auswahl;
  es wird weiterhin erst nach ausdrücklichem Übernehmen eine API aufgerufen.
  „Vorschau ansehen“ fokussiert die Vorschau, ohne Daten zu übernehmen.
- Dreisätzige Einwilligungs-Kurzfassung; der vollständige unveränderte und
  versionierte API-Wortlaut ist über „Mehr anzeigen“ erreichbar. Die tatsächliche
  Aufbewahrung bleibt eine eigene Zeile. Zustimmung initial ungecheckt,
  Widerruf und Löschung unverändert.
- Neuer UI-Baustein ParticipantMemoryGroup mit Test und interaktivem Katalog.
  Kein Feature-CSS. Neue Texte im check:i18n-Katalog (de/en, cs/pl als
  machine-review-pending); Oberfläche weiterhin nur freigegebene de/en.
- Browser-Fixture mit realistischem Vereinsnamen, ursprüngliche Vereinsdaten und
  Gedächtniseinstellungen im finally wiederhergestellt. Eigenes serielles
  Playwright-Projekt participant-memory nach destructive; zusätzlicher
  Isolationstest, unveränderte Shared-Data-Schutzassertionen.

Schnitt C bleibt wegen des widersprüchlichen Fristauftrags blockiert:
Core-Untergrenze, Datenbank-CHECK und bestehende Schutztests verlangen
365–1095 Tage/730 Standard. Auch der freigegebene Entwurf und der versionierte
Einwilligungswortlaut nennen 12–36 Monate/24 Standard. 3–36 Monate/12 Standard
benötigen einen ausdrücklich abgestimmten Backend-, Schema- und Wortlautwechsel;
eine UI darf weder 3 Monate anbieten, die abgelehnt werden, noch einen falschen
Standard anzeigen. Keine Schutzassertionen oder API-Härtungen dafür verändert.

Produktprüfung der Lead-Korrekturen: Entwurfsbilder direkt gerendert angesehen,
Realbrowser 1/1 grün und drei Vorher/Nachher-JPEGs direkt geprüft unter
review/f412 (Angebot 1440/390 px und Einwilligung 390 px). Keine wirkungslosen
Bedienelemente gefunden; Fahrzeugwahl wird ohne nutzbares Ziel verborgen.
Restdifferenzen zum Entwurf: Gruppen sind bedienbare Hauptschalter plus Disclosure
statt statischer Hakenzeilen; reale Daten ohne Telefon/Unterlagen erzeugen keine
Platzhalterzeilen; längere echte Veranstaltungsnamen umbrechen. Vereinslogo nur,
wenn konfiguriert (eigener Regressionstest); Smoke-Fixture besitzt keines.
Die separate Gedächtnis-Seite hat keine erfundenen Veranstaltungs-Tabs;
Verwaltungseinstieg und Zurück-Link bleiben nutzbar. Es gibt keine Montage einer
nicht implementierten Vereinssteuerung: Schnitt C/Fristvertrag bleibt offen.
