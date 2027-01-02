# Changelog

Alle nennenswerten Änderungen an NENNBOX stehen in dieser Datei. Das Format folgt
[Keep a Changelog](https://keepachangelog.com/de/1.1.0/), die Versionierung folgt
[Semantic Versioning](https://semver.org/lang/de/).

Es gibt noch kein veröffentlichtes Release und kein Git-Tag. „Unreleased“ sammelt
deshalb alle Änderungen ab der Arbeit an **Community 1.0**
([#250](https://github.com/vinzenzgeisler/nennbox/issues/250)), beginnend mit
PR #251. Die Pakete tragen vorläufig die Version `0.1.0`.

**Pflege:** Jeder Pull Request ergänzt „Unreleased“ in Nutzersprache, einen
Eintrag pro Änderung unter Added, Changed, Fixed, Removed oder Security, mit PR-Nummer.
Beim Release wird „Unreleased“ in einen Abschnitt mit Version und Datum umbenannt
und ein neuer, leerer „Unreleased“-Abschnitt angelegt. Siehe
[CONTRIBUTING.md](CONTRIBUTING.md).

## [Unreleased]

### Added

- **Teilnehmersprachen · Rechtstext-Prüfung und Portal-Unterbau:** Vor dem Öffnen braucht jede angebotene Sprache eigene Teilnahmebedingungen und erforderliche Veranstaltungs-Rechtstexte; auch die Übersichts-Checkliste prüft sie. Direkt bei der Sprachauswahl stehen fehlende Sprachfassungen samt Weg zum Editor. Persönliche Portal-Links, Bestätigungscodes und Adressänderungen reichen die vorbereitete Teilnehmersprache unverändert weiter. Vollständige DE/EN-Veranstaltungen bleiben nutzbar; CS/PL gesperrt. Migration 0101 begrenzt bestehende Sprachlisten auf vollständige Event-Rechtstexte (Fallback DE), ohne Anmeldungen/Entwürfe zu ändern; neue Events behalten DE+EN. Die Autorensprache übernommener Vereins-Rechtstexte bleibt ein eigener offener Schnitt (#514, Part of #109).

- **Teilnehmersprachen · Nennungs-Datenpfad:** Nennungen, Entwürfe und neue Antworten reichen die vorbereitete Teilnehmersprache unverändert weiter (additive Migration 0100); gespeicherte Zustimmungen behalten die Sprache des akzeptierten Texts. Alte Antworten bleiben unverändert wiederholbar. CS/PL bleiben im Formular gesperrt; Rechtstext-Bereitschaft, Teilnehmerbereich und vollständige Mail-/PDF-Ports folgen separat (#512, Part of #109).

- **Teilnehmersprachen · Beifahrer-Unterbau:** Beifahrer-Verträge und Datenbank bereiten DE/EN/CS/PL vor; nachgetragene Beifahrer übernehmen die gespeicherte Fahrersprache. Persönliche Links verbrauchen bei nicht mehr angebotener Sprache keine Zustimmung und keinen Token. Vorbereitete CS/PL-Ansichten bleiben gesperrt; vollständige Rechtstext-Bereitschaft sowie Mail-/PDF-Sprachpfade folgen separat (#503, Part of #109).

- **Teilnehmersprachen · Formularauswahl:** Das Nennformular und seine geschützte Vorschau zeigen nur angebotene, bereits nutzbare Veranstaltungssprachen. Einsprachige DE-/EN-Veranstaltungen starten in ihrer angebotenen Sprache; bestehende DE/EN-Formulare bleiben umschaltbar, vorbereitete CS/PL-Sprachen gesperrt. Beifahrer, sprachbezogene Rechtstext-Bereitschaft und Mail-/PDF-Ports bleiben eigene Folgeschnitte (#502, Part of #109).

- **Angemeldet bleiben:** Vereinsadmins wählen in Einstellungen › Sicherheit eine gleitende Sitzungsdauer von 12 Stunden, 1, 7 oder 30 Tagen sowie eine begrenzte absolute Obergrenze. E-Mail-Code-, Passwort- und Passkey-Anmeldung bieten eine vorausgewählte Geräte-Checkbox; ausgeschaltet gilt eine kurze Sitzung von höchstens 12 Stunden. Deutsch und Englisch, ohne neue Seiten-Styles (#495, Fixes #486).

- **Angemeldet bleiben · Backend-Grundlage:** Community-Sitzungen gelten standardmäßig 7 Tage gleitend und höchstens 30 Tage absolut. Vereinsadmins können die begrenzte Laufzeit per API ändern; die Änderung gilt auch bei der nächsten Prüfung vorhandener Sitzungen. Die Login-API unterstützt kurze Geräte-Sitzungen. Sicherheitseinstellungen und Geräte-Checkbox folgen als eigener UI-Schnitt (#492, Refs #486).

- **Veranstaltungsbezogene Einstellungen · Backend-Grundlage:** Die Veranstaltungs-Konfiguration liefert ihre geerbten Vereinsvorgaben und die wirksamen Formular-, Änderungsrechte- und Designwerte direkt mit. Schreibzugriff bleibt auf eigene Veranstaltungen beschränkt; UI-Freigabe, automatische E-Mail-Vorlagen und Bildverwaltung folgen separat (#482, Part of #469).

- **Teilnehmersprachen · Nennungsprüfung:** Neue Nennungen, gespeicherte Entwürfe und deren Wiederaufnahme akzeptieren serverseitig nur angebotene Veranstaltungssprachen. Nicht angebotene Sprachen liefern einen klaren Fehler; ein abgelehnter Wiederaufnahmelink wird nicht verbraucht. Formularauswahl, Beifahrer-/Teilnehmerbereich, Rechtstextprüfung und Mail-/PDF-Ports bleiben separate Folgeschnitte (#480, Part of #109).

- **Angebotene Sprachen im Event-Setup:** Deutsch und/oder Englisch vorbereitend auswählen, speichern und aus einer Veranstaltungsvorlage übernehmen; mindestens eine Sprache bleibt gewählt. Tschechisch und Polnisch sind sichtbar „in Vorbereitung“. Die Durchsetzung in Teilnehmerwegen, sprachbezogene Rechtstextprüfung sowie Mail-/PDF-Anbindung folgen separat (#479, Part of #109).

- **Teilnehmersprachen · Event-Grundlage:** Veranstaltungen können angebotene Sprachen zentral speichern (DE/EN als unveränderter Standard, CS/PL vorbereitend). Übersetzungen von Veranstaltungsnamen, Hinweisen und Klassen behalten einen expliziten Bearbeitungsstatus; vorhandene Originaltexte bleiben erhalten. Die Freischaltung im Formular, Sprachwahl im Event-Setup und Mail-/PDF-Anbindung folgen separat (#478, Part of #109).

- **Startnummer und Startgeld direkt bearbeiten:** Beide Werte lassen sich im Eigenschaften-Block am Ort ändern, auch auf dem Handy und über das Zeilenmenü. Konflikte stehen direkt am Feld; Betragsänderungen verlangen einen Grund und verändern keine Zahlungsbuchungen (Fixes #447).

- **Einladung für bestimmte Veranstaltungen:** Im Einladungs-Dialog lässt sich „Ganzer Verein“ oder eine Auswahl von Veranstaltungen wählen. Die Team-Liste zeigt je Person „Ganzer Verein“ oder die Veranstaltungen; Einladungsmail und Annahme-Seite nennen vorab nur deren Namen. Personen mit Veranstaltungszugang sehen nur ihre Veranstaltungen, keine Vereinsbereiche (Team, Vereinsdaten, Domain, Rechtstexte, Zahlungsarten, Erscheinungsbild) und erhalten für fremde Links die ruhige 404-Seite (Fixes #444).

- **Echte Formular-Vorschau:** Veranstalter können das Nennformular auch im Entwurf oder nach Nennschluss mit gespeicherten Klassen, Texten, Sprachen und Erscheinungsbild prüfen. Nur für angemeldete Admins; ohne Speichern, Versand, Upload oder Zahlung. Die Hauptaktion steht auf dem Handy unter dem Beschreibungstext (Fixes #430).

- **Teameinladungen verständlich:** Mail und Annahmeseite zeigen den Verein mit hinterlegtem Logo, die Rolle mit ihren Aufgaben und den Einladenden; abgelaufene, widerrufene oder bereits angenommene Links führen auf eine ruhige Hinweisseite. Deutsch und Englisch, ohne vorab interne Vereinsdaten offenzulegen (Part of #444).

- **Doppelnennungen vergleichen:** Zwei Nennungen nebeneinander oder auf dem Handy untereinander prüfen, Abweichungen erkennen und beide mit protokollierter Paarentscheidung behalten; der vorhandene Absageablauf bleibt verfügbar. Keine Zusammenführung von Daten (Part of #419).

- **Onlinezahlung im Vereinsdesign:** Zahlungsfelder mit eigener Zusammenfassung, Vereinsfarben und eigenem Zahlen-Button statt der bisherigen Stripe-Komplettseite. Bekannte E-Mail und Veranstaltungsname werden übernommen; Karten-Wallets erscheinen auf passenden Geräten. Link und Lastschrift bleiben ausgeschlossen; die Zahlungsarten-Auswahl erhält ruhige Abstände (Part of #425).

- **Erscheinungsbild · Grundlage:** Vereine und Veranstaltungen können ein eigenes quadratisches PNG-Icon sicher speichern; bestehende Logo-, Farb- und Vererbungsdaten bleiben erhalten. Die eigene Einstellungsseite und die sichtbare Icon-Anbindung folgen separat (Part of #435).

- **Haftverzicht · Verfahren einstellbar:** In Einstellungen › Druck legst du je Veranstaltung fest, ob der Haftverzicht vor Ort am Veranstaltungstag unterschrieben und nachgehalten wird (Standard für neue Veranstaltungen), vorab zum Ausdrucken bereitgestellt wird oder gar nicht nachgehalten wird. Vor Ort zählt er vorab nicht als fehlend, „Nicht nachhalten“ blendet Haken, Zähler und Teilnehmerhinweis aus. Bestehende Veranstaltungen behalten das bisherige Verhalten (vorab) (Part of #421).

- **Haftverzicht · direkt abhaken:** In „Was fehlt“ (Desktop und Handy) steht der Haftverzicht mit „Als unterschrieben markieren“ in einem Klick, dazu „Haftverzicht erhalten“ im Zeilenmenü der Nennungsliste und als Mehrfachaktion in der Auswahlleiste, jeweils mit Hinweis „Rückgängig“. Berechtigung `entry:inspect` und Verlauf (Wer/Wann) wie beim bisherigen Haken (Part of #421).

- **Verwaltungslinks:** Jede Ansicht und Nennung hat eine eigene URL mit Browser-Zurück/Vor und Neuladen. „Link teilen“ teilt einen reinen Verwaltungslink ohne Teilnehmerdaten und ohne zusätzliche Zugriffsrechte (#426). Aktive Menüpunkte führen zurück zur Liste, Breadcrumb-Vorfahren sind klickbar und „Alle Einstellungen“ heißt „Einstellungen“.

- **Teilnehmer-Gedächtnis · Vereinssteuerung:** Administratoren können das freiwillige, vereinsinterne Gedächtnis in den Einstellungen ein- und ausschalten und 12–36 Monate nach letzter Nutzung wählen (Standard 24). Standardmäßig bleibt es ausgeschaltet; Abschalten löscht nur das Gedächtnis. Neue Fristen gelten auch für bereits gespeicherte Angaben, Änderungen werden protokolliert (#422, Part of #401).

- **Teilnehmer-Gedächtnis · Oberfläche:** Eigener persönlicher Mail-Zugang, einzeln abwählbare Vorschau, bearbeitbare Übernahme ins Nennformular, gespeicherte Fahrzeuge sowie ausdrückliche eigene Einwilligung und bestätigtes Löschen. Keine Gesundheits- oder Drittdaten, keine automatische Übernahme und keine Zusammenführung von Nenngruppen. Vereinssteuerung und neuer Friststandard bleiben offen (#412, Part of #401).

- **Entwicklungsdokumentation:** Kompakte Repo-Karte mit Paketaufgaben, Testwegen und Lane-Regeln (#405, Part of #380).

- **Teilnehmerbereich, Teil 2:** Unterlagen mit Prüfstatus und wiederholbarem Upload, gebuchte Zahlungs- und Erstattungsbelege sowie Nachrichten und Fragen als eigene Bereiche. Zugang und Sicherheitsabfrage nutzen dieselbe ruhige Hülle mit direkt zugeordneten Feldfehlern; Schutz, Sitzungsgrenzen und Server-Sperren bleiben unverändert (#404, Part of #362).

- **Design-Library-Disziplin:** Ein CSS-Ratchet verhindert wachsende App-Styles, rohe Farb-/Pixelwerte und zusätzliche Lint-Ausnahmen; bestehende Altlasten dürfen nur sinken (#394, Part of #134).

- **Hilfe im Profilmenü:** Community bietet auf Desktop und Handy konfigurierbare Links zu Dokumentation, GitHub-Fehlermeldungen, Repository und Releases. Supportformular und Supportversand sind ausschließlich in der Cloud verfügbar, auch wenn Community eine Supportadresse konfiguriert hat (Closes #378).

- **Installierbare App (PWA):** Verwaltung und Teilnehmerbereich lassen sich auf Handy und Desktop installieren (Manifest, Icons, Start ohne Browserleiste). Kleiner Service Worker nur für die App-Hülle mit Seite „Keine Verbindung“, sichtbares „Neu laden“ bei neuer Version, ablehnbarer Installationshinweis nur auf dem Handy; iOS-Anleitung unter Hilfe. Kein Caching von API, Dokumenten oder personenbezogenen Daten; Anmeldung unverändert. Bei vorgeschaltetem Zugangsschutz müssen `/manifest.webmanifest`, `/sw.js`, `/offline.html` und `/icons/*` ausgenommen werden, siehe [App installieren](docs/self-hosting/app-installation.md) (Closes #381).
- **Profil und Support:** Eigenes Konto mit Name und Sprache sowie direkte Einstiege zu Passkeys, Passwort, Geräten und Hilfe. Optionales Supportformular mit Antwort an das angemeldete Konto über die Mail-Outbox; ohne Supportadresse bleibt es ausgeblendet (#375, Closes #360).
- **Verwaltung:** Gruppierte und feldweise durchsuchbare Einstellungen über Profilmenü und Suche statt Seitenleistenlink. Kasse vor Ort steht bei Zahlungsarten, Druckkonfiguration in Einstellungen; Drucken bleibt in der Liste. Die Übersicht ergänzt ausschließlich die lokalisierte persönliche Begrüßung (#375, Closes #356, Closes #357, Part of #361).

- **Passwort-Anmeldung:** Optionales Passwort zusätzlich zu E-Mail-Code und Passkey; Festlegen und Ändern unter Konto → Sicherheit mit frischer Bestätigung. „Passwort vergessen?“ setzt es per Mail-Code zurück und meldet andere Geräte ab. Argon2id, mindestens 15 Zeichen ohne Kompositionsregeln und gemeinsame Konto-/IP-Limits; Änderungen rotieren die aktuelle Sitzung (#367, Closes #343).

- **Mehrsprachigkeit:** Gemeinsame Sprachgrundlage mit automatischer Katalogprüfung; Validierungsmeldungen des Nennformulars verwenden einen gemeinsamen DE/EN-Katalog. CS/PL-Meldungen sind für die weitere Umsetzung vorbereitet und warten auf muttersprachliche Prüfung (#348). Noch keine Freischaltung unvollständiger Formularsprachen (#349, Part of #109).

- **Teilnehmerbereich:** Eigene Zahlungs- und Erstattungsbelege als PDF aus der bestehenden Buchhaltung; Nachrück-Angebote mit Frist und ehrlichem Hinweis zur Bestätigung beim Nennbüro. Absage, Rückzug, Veranstaltungsende und Archiv erklären Status und verbleibende Möglichkeiten, ohne Teilnehmerkonto oder Zusammenführung fremder Nenngruppen (Refs #278).
- **Nennbüro-Freigaben:** Änderungswünsche als Filter/Reiter der Nennungsliste und gemeinsame Freigabesicht, auch im mobilen Listen-/Sheet-Modell; Entscheidungen nutzen weiterhin die bestehende Einzelprüfung mit Begründung bei Ablehnung (Refs #278).

### Security

- **Teilnehmer-Gedächtnis:** Gemeinsame Sitzungs-/Clientlimits, begrenzte Wartezeit beim Bestätigen und zusätzliche Vereinsgrenzen schützen den bestehenden Zugang. Gemeinsam genutzte Adressen zeigen auch nach einer früheren Einwilligung keinen persönlichen Status; mehrfache Unterlagenübernahme bleibt atomar. Ein eigener Verwaltungsread erlaubt Widerruf auch ohne offene Veranstaltung (#410, Part of #401, Refs #246).

- **Konto-Sicherheit:** Passwortänderungen und Sitzungswechsel verlängern die fünfminütige Bestätigungsfrist nicht. Unterstützte ältere Passwort-Hashes werden bei erfolgreicher Anmeldung sicher aktualisiert, statt die Anmeldung nach Parameterwechseln zu verhindern (#367).

- **Teilnehmer-Link und Löschung:** Link-Anforderungen gleichen normale Antwortlaufzeiten an; parallele Anforderungen und Neuversand erzeugen höchstens eine Mail je Nenngruppe und Minute. Autorisierte Widerrufe bleiben wirksam, unauthentifizierte Anfragen entwerten keine bestehenden Links. Gesundheitslöschung nennt bei Ratenlimit oder vorübergehender Störung eine Wiederholungsmöglichkeit; ein Routentest schützt vor Umgehung durch gefälschte XFF-Header (Refs #278).

### Changed

- **Mobile Nennungsliste · Suche:** Der „123“-Schalter mit Ziffernblock entfällt (Owner-Entscheid 02.01.); die Suche nutzt die normale Systemtastatur, Startnummern werden als Text getippt und filtern wie bisher. „Fertig“ bleibt. Die Kasse vor Ort behält ihren Ziffernblock (#487).

- **Event-Mitglieder:** Formular, Teilnehmerbereich, E-Mail-Nachrichtenvorlagen und Farben/Texte der eigenen Veranstaltung sind über die Einstellungen erreichbar, soweit die bestehende Rolle dies erlaubt. Geerbte Werte und die rein veranstaltungsbezogene Wirkung werden angezeigt; automatische Vereinsmails und Bild-Uploads bleiben gesperrt (#483, Part of #469).

- **Formular-Vorschau:** Die reine Admin-Vorschau zeigt keine wirkungslose „Zwischenspeichern“-Aktion mehr. Auf dem Handy bleibt Weiter die einzige Hauptaktion; Zurück steht mit Abstand daneben (Part of #430).

- **Nennungsdetail:** Offene Änderungsanfragen stehen auf Desktop und Handy direkt in „Was fehlt“ und lassen sich dort mit Bisher/Beantragt übernehmen oder begründet ablehnen. Zeilen, Anzahl und Verlauf aktualisieren sich nach der Entscheidung (#432, Fixes #418).

- **Einstellungen:** Das vertraute Untermenü steht auch neben der Desktop-Übersicht. Formularregeln mit Aus/Freiwillig/Pflicht, Geltungsbereich, Live-Vorschau und getrennte Zahlungswege einschließlich Kasse vor Ort sowie alle übrigen Einstellungsseiten verwenden gemeinsame Library-Bausteine. Der Teilnehmerbereich beginnt mit den Änderungsrechten; sämtliche bisherigen Optionen, Berechtigungen und der Verwaltungsrahmen bleiben erhalten (#403, Refs #396).
- **Teilnehmerbereich, Teil 1:** Luftige Kopfzeile und Menüleiste, persönliche Begrüßung mit nächstem Schritt, sichtbare Einstellungen und Änderungsanträge mit Status. Angaben verwenden die gemeinsamen Formularfelder einschließlich vollständiger Land-Auswahl; Schutz und Freigaben bleiben unverändert (#402, Part of #362).

- **Nennformular:** Schrittanzeige, Feldhinweise, Einblendungen, Aktionsleiste und Karten verwenden gemeinsame Design-Library-Bausteine; Aussehen und Ablauf bleiben unverändert (#393).

- **Öffentliches Nennformular, Teil 2:** Nummernfreie Schritte mit dünnem Fortschrittsbalken, persönliche Titel und großzügige Karten. Handy-Aktionen nennen den Zielschritt und bleiben unten erreichbar. Fehler erscheinen nur am Feld; der Fokus springt zum ersten Fehler, eine kurze Status-Einblendung ersetzt den dauerhaften Fehlerkasten. „Nennung offen“ bleibt eine schlichte Infozeile; Konfiguration und Vereinsbranding bleiben erhalten (#387, Part of #365).

- **Nennungsdetail am Desktop:** Fehlende Unterlagen direkt öffnen, Fahrer- und Fahrzeugdaten in bearbeitbaren Karten und gruppierte, klar erkennbare Aktionsknöpfe. Die schlanke Handy-Ansicht bleibt unverändert (#376, Closes #358).

- **Ticket-Warteschlange am Desktop:** Suche, Filter und Meine Tickets, rechte Vorschau mit gespeichertem Trenner sowie Detailseite mit Status, Zuständigkeit, gemeinsamem Verlauf und Antwort oder interner Notiz. Kompakte Desktop-Filter, kollisionsfreie Vorschau und direkt gespeicherte Zuständigkeit/Status. Die bestehende Handy-Ansicht bleibt erhalten (#376, Closes #359).

- **Öffentliches Nennformular:** Klassenwahl zuerst, konfigurationsabhängige Schritte, einheitliche Felder mit freiwilligen Angaben, Fehler direkt am Feld und verlinkter Zusammenfassung sowie vollständige lokalisierte Länderauswahl. Auf dem Handy bleiben Zurück/Weiter erreichbar, Fehlerlinks halten Feld und Meldung oberhalb der Leiste sichtbar. Die Übersicht zeigt das Geburtsdatum im gewählten Sprachformat; Vereinsbranding, Entwürfe und Zahlungswege bleiben erhalten (#374, Part of #365).

- **Desktop-Anmeldung:** Normale E-Mail-Labels und gefüllte Hauptaktionen ohne Quadrat auch am Computer; Passkey bleibt die Sekundäraktion. Gilt ebenso für den Teilnehmer-Zugang, Handy und Vorschau-Hinweis bleiben unverändert (#346, Closes #342).

- **Intern:** Kontoauszug-Abgleich in Core und Postgres nach Fachgebiet geordnet, vorhandene Archiv- und Mandanten-Transaktionshilfen gebündelt. Verhalten und öffentliche Exporte unverändert (#345, Part of #293).

- **Self-Hosting:** Abgeschlossene Setup-Tokens werden entfernt; Diagnose- und Datenbankzugriffe haben Zeitlimits. Mailtests sind vor der Tokenprüfung limitiert, Datenbankpasswörter URL-kodiert und das App-Image hat einen HEALTHCHECK (#334, Closes #268).

- **Backup/Restore:** Bei defekter Datenbank erlaubt ein projektspezifischer Override eine Offline-Sicherung beider Volumes; Rollback, Unterbrechungen und Konfigurationsprüfung sind abgesichert. Image-Versionen sind verpflichtend, CI-Actions unveränderlich gepinnt (#334, Closes #268).
- Auf dem Handy führt die Ersteinrichtung zum Computer-Hinweis mit kopierbarer App-Adresse und E-Mail an die eigene Adresse (#331).

- **Handy-Polish:** Formularenden bleiben über Aktionsleiste und Navigation erreichbar; Labels im Teilnehmerzugang verwenden die normale Anmeldeschrift. Desktop unverändert (#330, Part of #316).

- **Handy-Abschlussrunde:** Zahlungsbereiche mit Zurück-Navigation, erreichbare Auswertungen, Wischaktionen mit Menüalternative, klarere Tickets/Nachrichten und Rechnungen. Anmeldung und Zugangslink-Anforderung verwenden ein kühles Handy-Layout und Code-Autovervollständigung; Desktop bleibt unverändert (#316, #310).

- **Handy-Verwaltung, Clean native Teil 2:** „Heute zu tun“ bündelt Prüfungen ohne Phasenleiste und Fülltexte; Doppelnennungen erscheinen einmal. Zahlungslisten, Rechnungen, Nachrichten und Tickets verwenden klare Gruppen und Status-Pillen, Einstellungen und Dokumente führen über antippbare Listen auf Unterseiten. Nachrichten an angezeigte oder ausgewählte Nennungen übernehmen deren Empfänger; „Fertig“ in der Auswahl konkurriert nicht mehr mit „Zulassen“. Desktop unverändert (Part of #316).

### Added

- **Passkey-Schutz:** Hinzufügen nur innerhalb von fünf Minuten nach echter Anmeldung in derselben Sitzung; IP-Installationen erhalten einen verständlichen E-Mail-Code-Rückfallweg. Gerätebasierter Namensvorschlag, klare Hauptaktion, Erfolgsnotice und bestätigte Gefahr-Aktion auf dem Handy (#339).
- **Konto-Sicherheit:** Benannte Passkeys mit Autofill-Anmeldung und E-Mail-Code als Rückfallweg; aktive Geräte einzeln oder alle anderen abmelden. Rollen- und Mitgliedschaftsänderungen widerrufen bestehende Sitzungen (#339, Part of #248).

- In ausdrücklich geschützten Entwickler-Vorschauen können Anmeldecode und Teilnehmer-Link direkt aus der lokalen Testmail übernommen werden (Refs #327).

- Kontoauszug-Abgleich im Zahlungsbereich: CAMT.053-Kontoauszüge und CSV-Exporte gängiger deutscher Banken hochladen (Spalten werden erkannt, mit Vorschau und eigener Spaltenwahl), Zahlungseingänge als „sicher“, „prüfen“ oder „nicht zuordenbar“ vorgeschlagen und erst nach Bestätigung als Zahlung gebucht. Doppelter Import derselben Umsatzzeile wird erkannt, Teilzahlungen werden gebucht, Überzahlungen nicht. Nur sichtbar, wenn Überweisung aktiv ist; Hinweis im Überblick bei nicht gebuchten Eingängen (#287, #314).
- Veranstaltungsmodus mit Kasse vor Ort: Bar-/Karteneinnahmen, Wechselgeld-Anfangsbestand (vom Lead bestätigte bewusste Scope-Erweiterung, keine ursprünglich spezifizierte Anforderung aus #288), vorhandene PDF-Quittung und unveränderlicher Netto-Tagesabschluss je Benutzer/Kasse mit Soll/Ist-Abweichung; gemeinsame Abschlussübersicht für Buchhaltungsberechtigte und Archivierungsschutz bei offenen Kassen (#288, #312).

- Nennbüro sieht fehlgeschlagene Sicherheitsabfragen (Postleitzahl bzw. Geburtsdatum) im Verlauf der Nennung: ein zusammengefasster Eintrag je Sitzung und Zeitfenster, zum Beispiel „Sicherheitsabfrage: 3 falsche Antworten (12.12., 14:02–14:05)“. Ist die Abfrage nach 15 Fehlversuchen gesperrt, zeigt die Nennung das deutlich an, mit dem Hinweis, dass der Teilnehmer die Sperre über den Mail-Code selbst aufhebt. Die eingegebene Antwort, IP-Adresse und Gerät werden nie gespeichert oder angezeigt; sichtbar nur mit Lesezugriff auf die Nennung (#321).

### Fixed

- **Konfigurierbarer Nennungsablauf:** Abläufe ohne Warteliste oder ohne Ablehnung lassen sich auch bei späteren Änderungen bestätigen; vorhandene Status müssen weiterhin erreichbar sein. Eine systematische Variantenprüfung begleitet die Änderung (#504, Part of #498).

- **Flüssige Wischgesten auf dem Handy:** Listenzeilen folgen dem Finger, decken Aktionen erst bei eindeutigem horizontalem Wischen auf und schließen beim Scrollen oder Außenkontakt. Normales Tippen, Zoom und Browser-Zurück am Bildschirmrand bleiben verfügbar (#471, Fixes #465).

- **Nennungsliste am Desktop:** Klasse, Status und Vollständigkeit lassen sich direkt im Spaltenkopf filtern und zurücksetzen; die Sortierung bleibt erreichbar. Strg/Cmd+A wählt alle sichtbaren Nennungen auch ohne Vorauswahl oder Tabellenfokus, nicht aber beim Bearbeiten eines Feldes oder in offenen Dialogen (#472, Fixes #470).

- **Einstellungen: ruhiger Seitenwechsel auch auf dem Handy:** Beim Wechsel zwischen Einstellungsseiten und zurück zur Übersicht springt nichts mehr nach unten (Formular, Druck, Übersicht) und bereits geladene Formular-Einstellungen erscheinen beim erneuten Öffnen sofort (Part of #456).

- Fahrzeugfotos lassen sich in Verwaltung und eigenem Teilnehmerbereich per Klick oder Tipp groß öffnen; Schließen per Escape, Schaltfläche oder Hintergrund. Der Upload-Hinweis entfällt (Fixes #445).

- **Nennungsdetail:** Beifahrer stehen wie Fahrer und Fahrzeug in einer gemeinsamen Kartenoptik – auch ohne Angaben und auf dem Handy. Datenstatus erscheint als ruhige Pille mit getrenntem Datum; Verlauf, letzte interne Notiz und Unterlagen/Zahlung erhalten ebenfalls einen Rahmen (#446).

- **Teilnehmerbereich:** Kopfzeile, Menü und alle Unterseiten haben gemeinsame Außenkanten; die beiden Übersichtskarten stehen auf gleicher Höhe (#431, Fixes #416).

- **Teilnehmerbereich:** Unterlagen mit ruhigen Status-Pillen und getrennten Karten, Kamera nur auf dem Handy, Sicherheitsdialog mit Feldfehlern und neutralem Hintergrund; Zahlungen bleiben auch ohne Forderung erreichbar (#404).

- **Teilnehmerbereich:** Vereinslogo aus der Konfiguration, Sprachauswahl und Teilnehmerinitialen in der Kopfzeile; Angaben ändern in getrennten Karten und Uploads ohne doppelte Beschriftung (#402).

- **Verwaltung:** Einstellungssuche mit abgesetzter Zählzeile und kompakter Desktop-Brotkrume; Drucken direkt in der Filterzeile der Desktop-Nennungsliste statt eigener Leiste. Fahrzeugbild und Platzhalter bleiben auch bei mehrzeiligen Hinweisen an der Namenszeile ausgerichtet. Handy-Nennungsliste und Druckeinstellungen bleiben unverändert (#383).

- **Passkey hinzufügen:** Frische Anmeldung genügt; andernfalls E-Mail-Code oder vorhandenen Passkey direkt im Sicherheits-Sheet bestätigen und ohne Abmeldung fortfahren (#367, Closes #363).

- **Nennungsinteraktionen:** Die sichtbare Vorschau bleibt beim Auswählen stabil; erneuter Klick lädt sie nicht neu, Doppelklick öffnet das Detail ohne Zwischenaufbau. Zusammenfassungen beantragter Änderungen bleiben auch für die ausgewählte Nennung beim Handywechsel erhalten. Handy-Wischaktionen respektieren vertikales Scrollen, reagieren direkt auf gültige Touch-Releases ohne Doppelaktivierung und bleiben per Menü erreichbar. Die Inline-Suche endet auch durch Außentipp, Zurück oder die sofort bedienbare Navigationsleiste (#368, Closes #355).

- **Nennformular und Änderungen:** Fahrer, Notfallkontakt und Beifahrer müssen unterschiedliche Personen sein; eine als Fahrer-Telefon angegebene Notfallnummer wird ebenfalls abgelehnt. Konflikte erscheinen am betroffenen Formularfeld; Beifahrerkonflikte im Fahrerportal erst nach dem Speichern, ohne Beifahrerdaten auszuliefern (#366, Closes #364).

- **Nennungsliste:** „Nennungen“ wird auf Desktop und Handy nur einmal als Überschrift ausgegeben; die Liste ist für Screenreader mit dem vorhandenen Seitentitel beschriftet (#341).

- Hinweise und Fehlermeldungen im Nennbüro – etwa bei Nennungsdetails, Änderungsanfragen, Warnungen und im Einrichtungsassistenten – erscheinen einheitlich im Büro-Hinweisstil statt mit grünem Hintergrund und rotem Rand (#324).

### Security

- **Teilnehmer-Zugang:** Die Kontaktadresse lässt sich nach Sicherheitsabfrage und Code an das neue Postfach ändern; bisherige Links und Geräte werden danach abgemeldet, die alte Adresse wird informiert. Code-Mails sind zusätzlich je Nennung begrenzt. Abgelaufene Zugänge werden im vorhandenen Aufräumlauf entfernt; gesperrte Sitzungen blockieren dabei nicht die Bereinigung anderer Nenngruppen (#320); Nennbüro-Widerrufe protokollieren den Akteur und anonymisieren ihn nach Ablauf der Aufbewahrung. Fehlversuche bleiben ohne Inhalt; das Nennbüro sieht sie seit #321 zusammengefasst im Verlauf. (Refs #307)

- **Persönliche Mail-Links:** Jede Teilnehmer-Mail (Eingang, Status, Zahlung, Zahlungserinnerung, Dokument-Rückfrage, Ticket-Antwort, Änderungsentscheidung) trägt einen persönlichen Anmeldelink. Das Token steht im URL-Fragment und wird per POST eingetauscht, bleibt also in Referer und Server-Logs unsichtbar; GET-voröffnende Mail-Scanner verbrauchen nichts. Datenbank und Mail-Outbox enthalten kein einlösbares Token und keinen Code im Klartext: gespeichert sind nur Hash bzw. eine Nonce, aus der der Worker beim Versand das Token ableitet. Links sind 30 Tage oder bis 14 Tage nach Veranstaltungsende mehrfach nutzbar, gelten nur für die eigene Nenngruppe und gehen nur an deren aktuelle Kontaktadresse (auch bei Ticket-Antworten). Sie werden bei Adresswechsel über die Kontaktadresse, „Überall abmelden“, Nennbüro-Widerruf und vollständigem Rückzug ungültig. Die Geräte-Anmeldung gleitet 30 Tage (HttpOnly, SameSite=Strict, Cookie wird höchstens einmal täglich erneuert). Gesundheitsdaten sowie Geburtsdatum, Anschrift, Telefon und Führerscheinnummer sind ohne Step-up serverseitig ausgeblendet (im Portal „Anzeigen“) und nicht les-, änder- oder löschbar; Name, Klasse, Status, Startnummer, Unterlagen- und Zahlungsstand bleiben sichtbar. Step-up: Standard ist eine Sicherheitsabfrage wie bei einem Paketdienst (Postleitzahl der hinterlegten Anschrift, ohne Anschrift das Geburtsdatum; serverseitig normalisiert verglichen, einheitliche Antwort, 5 Fehlversuche je Sitzung atomar gezählt, 15 je Nenngruppe, danach für die Gruppe hart gesperrt bis ein Mail-Code eingelöst ist und eine einmalige Info-Mail an den Inhaber; gilt 24 Stunden und nur für die Person, deren Angabe geprüft wurde). Ohne beides oder per „Stattdessen Code per Mail“: Code ans Postfach (10 Minuten, einmalig, 5 Versuche atomar gezählt, höchstens 3 Codes je Sitzung in 15 Minuten, Step-up 15 Minuten) oder ein Link, der höchstens 15 Minuten alt ist. Abgelaufene Links bieten mit einem Klick einen neuen Link an die maskiert geschriebene Adresse; alle Antworten sind einheitlich, um nichts über gültige Adressen zu verraten; widerrufene Links blockieren den Neuversand nicht. Jede Einlösung, jeder Widerruf und jede Step-up-Bestätigung wird protokolliert; das Nennbüro kann die Zugänge einer Nennung mit einem Klick widerrufen. Die Löschung von Gesundheitsdaten nach Rückzug bleibt ohne Step-up erreichbar. Altlink-Rückbau folgt in #305; die Zusammenführung des Teilnehmer-Gedächtnisses bleibt in #195/#246 offen. (#291)

- **Zahlungsbereich:** Fristen und Erinnerungsverlauf sind auch in der Datenbank gegen Änderungen an archivierten Veranstaltungen geschützt; Kassenbuch-Exporte bleiben protokollierbar. (#290)
- **Rechtstext-Datenschutz:** Ersetzte Memory-Einwilligungen werden beim Bereinigen sofort geschlossen und von Identitätsdaten getrennt. Dienstanbieter erscheinen nur bei aktivierter Onlinezahlung beziehungsweise beim zugeordneten Ticket-Postfach; Beifahrer-Notfallkontakte benötigen die eigene Gesundheitseinwilligung. (#289)

- **Datenschutz im Archiv:** Löschläufe bereinigen auch Memory-Kopien und gespeicherte Aufgaben; Rechnungsnachweise und Zahlungsreferenzen haben getrennte verbindliche Fristen. Archivschreibschutz und Dateilöschung sind gegen konkurrierende Zugriffe abgesichert. (#280)
- **Archiv und Fahrerportal:** Die Link-Anforderung antwortet für archivierte Veranstaltungen identisch für bekannte und unbekannte Adressen und schreibt nichts; Einlösen archivierter Links wird einheitlich abgelehnt („Link nicht verfügbar“). Abmelden und Sperren von Sitzungen und Links funktionieren weiterhin auch im Archiv. (#280)
- **Ticket-Mail:** Eine einzelne fehlerhafte oder manipulierte Mail kann den Maileingang nicht mehr blockieren; NUL- und Steuerzeichen werden vor dem Speichern entfernt. Die Absenderprüfung (Authentication-Results) wertet nur den Header des eigenen Mailservers und nur dessen DMARC-Ergebnis aus; `TICKET_IMAP_AUTHSERV_ID` ist bei aktivem IMAP Pflicht. Mails mit doppeltem `From:` werden abgewiesen, Eingangsdatensätze nach 30 Tagen gelöscht. (#283)

### Added

- **Verwaltung auf dem Handy, Teil 2 (Zahlungen, Übersicht, Tickets, Nachrichten):** Bis 600 px Breite und auf Touch-Geräten bis 860 px sind Zahlungen ein Bereich mit Auswahl-Sheet statt Reiterstreifen; Offene Posten, Buchungen und Erstattungen erscheinen als kompakte Zeilen mit Suche und Filter-Sheet, „Zahlung buchen“, „Erinnerung senden“ und „Rechnung stornieren“ liegen in der Fußzeile des Rechnungs-Sheets im Daumenbereich. Die Übersicht zeigt die Phase als dünne Leiste mit einer Zeile „Phase 2 von 6: Nennung offen“ und zweispaltige Kennzahlen ohne Überlauf. Tickets und der Postausgang der Nachrichten sind kompakte Zeilen, der Status-Filter und die Empfängerauswahl öffnen als Sheet, „Antwort senden“ bzw. „Nachricht senden“ stehen in einer Leiste unten. Knöpfe in Sheet-Fußzeilen sind mindestens 44 px hoch. Desktop und Tablet-Breiten bleiben unverändert; Wischgesten folgen später. (Teil von #292)
- **Verwaltung auf dem Handy, Teil 1 (Nennungsliste und Detail):** Bis 600 px Breite und auf Touch-Geräten bis 860 px zeigt die Nennungsliste kompakte, einheitliche Zeilen (Startnummer, Name, Status mit Klasse, Symbole für Fehlendes wie Zahlung, Unterlagen und Haftverzicht statt „x von 4“, kein Platzhalterbild). Die Suche bleibt oben fixiert und hat einen Ziffernblock für Startnummern. Status, Filter und Sortierung öffnen als Bottom-Sheet, Drucken und Druckeinstellungen liegen im Menü „…“. Es gibt keine Dauer-Kästchen mehr: Auswählen startet über „Auswählen“ im Menü oder durch langes Drücken, oben erscheint die Leiste „x ausgewählt“ mit den Sammelaktionen und „Fertig“. In der Detailansicht liegen der nächste Schritt und „Weitere Aktionen“ in einer Leiste im Daumenbereich unten. Sheets halten den Fokus, schließen mit Escape bzw. der Zurück-Geste und geben den Fokus zurück. Desktop und Tablet-Breiten bleiben unverändert. Zahlungen, Übersicht, Tickets und Nachrichten folgen im nächsten Eintrag (Teil 2), Wischgesten später. (Teil von #292)
- **Zahlungen als eigener Bereich:** Überblick (Soll, Ist, offen, überfällig, nach Zahlungsart, Verlauf, Hinweise), Offene Posten je Rechnung mit Filtern, Einzel- und Sammelaktionen (Zahlung buchen auch als Teilbetrag, bar oder Karte vor Ort, Erinnerung senden, Rechnung mit Grund stornieren) und Detailfenster mit Rechnungs-Ledger, Buchungen als Kassenbuch mit Beleg-PDF und deutschem CSV-Export (nur Administratoren, protokolliert) sowie die Erstattungswarteschlange. Fälligkeit je Veranstaltung (ab Zulassung, 14 Tage, höchstens bis Nennschluss) mit Nachtrag für bestehende Rechnungen; bis zu zwei freundliche Erinnerungen ohne Mahngebühren, manuell oder automatisch (standardmäßig aus), mit bearbeitbaren Vorlagen und Verlauf. Zahlungsarten sind vor der Veröffentlichung Pflicht; Entfernen einer Zahlungsart oder Ändern der Bankverbindung in der Nennphase ist geführt (Vorschau, Bestätigung, Protokoll). Die Rolle Kasse darf Erstattungen entscheiden (`payment:refund`). (#285)
- **Rechtstexte als Vorlagen:** Vereinsdaten vorausfüllen, Texte frei bearbeiten und bewusst als eigene Fassung übernehmen. Versionshinweise, öffentliche Datenschutz-/Teilnahmelinks, rechtliche Funktionshinweise und exakte Einwilligungsnachweise ergänzen die Anmeldung, den Teilnehmerbereich, Mails und Papierunterlagen. (#289; Refs #250)
- **Fragen als Tickets:** Teilnehmende stellen Fragen direkt bei ihrer Nennung; das Nennbüro beantwortet sie im gemeinsamen Posteingang, ergänzt interne Notizen und ordnet Zuständigkeit und Bearbeitungsstatus zu. Antworten nutzen den Vereinsabsender und das gemeinsame Mail-Layout. Optional liest ein externes IMAP-Postfach Mail-Antworten ein; ohne IMAP bleiben Unterhaltungen in der App verfügbar. Tickets unterliegen dem Archivschreibschutz und der Teilnehmer-Löschfrist. (Refs #43, #250)
- **Nicht zugeordnete E-Mails:** Antworten, die nicht übernommen werden konnten (unbestätigter Absender, unklarer Bezug, unlesbare Mail), erscheinen mit bereinigtem Text im Nennbüro und lassen sich einem Ticket als interne Notiz zuordnen oder verwerfen; Antworten unter oder zwischen zitiertem Text gehen nicht mehr verloren. Im Fragenformular steht ein Hinweis, keine Gesundheitsdaten zu senden. (#283)

- **Vereinsdaten in den Einstellungen:** Unter Einstellungen → Vereinsdaten lassen sich Vereinsname, Anschrift sowie Links zu Impressum und Datenschutz jederzeit ändern (nur Administratoren, Deutsch und Englisch). Die Anschrift steht in der Fußzeile aller folgenden Mails; eine eigene Veranstalteranschrift einer Veranstaltung hat weiter Vorrang. Jede Änderung der Vereinsdaten wird mit Person, Zeitpunkt sowie altem und neuem Wert protokolliert. (#277)
- **Abschließen und Archivieren:** Veranstaltungen nach ihrem Ende abschließen, schreibgeschützt archivieren, im Archivfilter finden und als Vorlage verwenden. Sichere endgültige Löschung nur ohne Rechnungen und mit Namensbestätigung. (#280)
- **Verbindliche Löschfristen:** Vorschau und Vereinsfrist von 3–36 Monaten (Standard zwölf), Gesundheitsdaten nach 14 Tagen, automatische Anonymisierung und wiederholbare Dateilöschung mit getrennten gesetzlichen Aufbewahrungen. (#280)
- **Teilnehmerbereich:** Aufgabenorientierte Übersicht mit Starts, Unterlagen, Zahlung,
  Daten und Veranstalternachrichten. Deutsche und englische Oberfläche, vorhandene
  Feldrechte und Freigabeanträge sowie Gesundheitslöschung bleiben direkt erreichbar.
  Nach dem letzten Rückzug funktioniert das reduzierte Löschangebot auch nach
  Neuladen; die Löschung ist gegen zu viele Anfragen begrenzt. Die Link-Anforderung
  bestätigt die Adresse, bietet erneutes Senden nach Wartezeit und Adresswechsel an;
  Bankangaben der Zahlung lassen sich einzeln kopieren. Abmelden beendet die
  Sitzung auch serverseitig; Anker innerhalb der Seite laden das Portal nicht mehr neu.
  (Refs #250, #267)

- **Selbstbetrieb mit Docker:** Fertige App-/Worker- und Web-Images, PostgreSQL und
  Caddy mit automatischem HTTPS, erzeugten Geheimnissen und persistenten Uploads.
  Der [Docker-Quickstart](docs/self-hosting/quickstart.md) beschreibt Einrichtung,
  [Upgrade](docs/self-hosting/upgrade.md),
  [Backup/Restore](docs/self-hosting/backup-restore.md) und
  [Fehlerbehebung](docs/self-hosting/troubleshooting.md).
  ([#35](https://github.com/vinzenzgeisler/nennbox/issues/35))
- **Nennformular und Änderungsrechte:** Eine zentrale Formular-Einstellung bündelt
  Felder, Optionen, Unterlagen und Einwilligungen. Teilnehmende ändern freigegebene
  Angaben selbst oder beantragen die Freigabe beim Büro; Entscheidungen erscheinen
  im Verlauf und werden per Status-Mail mitgeteilt. Gesundheitsangaben benötigen
  Einwilligung und können im Fahrerportal jederzeit gelöscht werden (#264; Refs #14, #21, #250).

- **Ablauf-Designer:** Geführte Schritte, gültige Vorlagen, Status-Mailvorlagen und
  gruppierte Navigation („Exporte“ heißt jetzt „Dokumente“); Aktivierungen zeigen die Auswirkungen auf bestehende
  Nennungen und protokollieren die atomare Umstellung (#262).

- **Online-Zahlung:** Teilnehmende zahlen im Nennformular und im Fahrerportal direkt
  in eingebettetem Stripe Checkout, ohne Weiterleitung. Lastschrift (auch SEPA) ist
  ausgeschlossen; die Zahlungsarten lassen sich auf Karte, PayPal und Klarna
  beschränken. Eine angefangene Zahlung wird fortgesetzt statt doppelt eröffnet.
  Die Zahlungsfrist (30–1440 Minuten) ist je Organisation und Veranstaltung
  einstellbar. Einrichtung: [Stripe-Anleitung](docs/self-hosting/stripe-payments.md).
  ([#251](https://github.com/vinzenzgeisler/nennbox/pull/251))
- **Nennzeitraum und Lebenszyklus:** Eine Veranstaltung kann einen Beginn und ein
  Ende der Nennung haben (mit Zeitzone und Sommerzeit). Nach dem Nennschluss nimmt
  das öffentliche Formular keine Nennungen mehr an. Veranstaltungen lassen sich
  schließen, wieder öffnen und ausdrücklich abschließen.
  ([#252](https://github.com/vinzenzgeisler/nennbox/pull/252))
- **Rückzahlung per Überweisung:** Bereits ausgeführte Rückzahlungen (ganz oder
  teilweise, mit Buchungsdatum und Notiz) werden als Beleg erfasst. Der Restbetrag
  wird geprüft; eine Wiederholung bucht nicht doppelt. Nur Admin und Kasse dürfen
  zurückzahlen. ([#253](https://github.com/vinzenzgeisler/nennbox/pull/253))
- **Eingebaute Anmeldung:** Anmeldung per E-Mail-Code (sechs Stellen, zehn Minuten
  gültig) ohne Passwort und ohne externen Identity-Dienst. Der erste Administrator
  richtet sich über `/setup` mit dem einmaligen `SETUP_TOKEN` und einem Mail-Code
  ein. Weitere Personen nehmen eine Einladung ohne Zutun des Betreibers an.
  ([#254](https://github.com/vinzenzgeisler/nennbox/pull/254))
- **Status-Mails:** Teilnehmende bekommen automatisch Mails bei Zulassung,
  Ablehnung, Zahlungseingang, Rückzahlung, abgelehnter Unterlage und Nachrücken von
  der Warteliste, auf Deutsch oder Englisch. Jede Vorlage lässt sich ein- und
  ausschalten und anpassen (nur Admin). Jede Mail enthält den Link ins Fahrerportal;
  Gesundheitsdaten stehen nie darin.
  ([#255](https://github.com/vinzenzgeisler/nennbox/pull/255))
- **Fahrerportal:** Zeigt Notizen, die für Fahrer sichtbar sind, den Wartelistenplatz
  mit Klasse und einen verständlichen Status.
  ([#255](https://github.com/vinzenzgeisler/nennbox/pull/255))
- **Onboarding:** Die geführte Einrichtung legt eine echte Veranstaltung als
  geschlossenen Entwurf an (Grunddaten, Nennzeitraum, Klassen, Startgeld,
  Plätze), speichert Bankdaten und Zahlungseinstellungen und startet für
  Administratoren automatisch, solange es noch keine Veranstaltung gibt. Eine frühere
  Veranstaltung dient als Vorlage für die neue (ohne Nennungen).
  ([#258](https://github.com/vinzenzgeisler/nennbox/pull/258))

### Changed

- **Verwaltung auf dem Handy, Variante A „Clean native“, Teil 1 (Grundlagen, Nennungsliste, Nennungsdetail):** Auf dem Handy (bis 600 px bzw. Touch bis 860 px) gibt es statt Brand-Leiste, Breadcrumb und Tab-Leiste eine schwebende Glas-Leiste mit vier Zielen (Übersicht, Nennungen, Zahlungen, Nachrichten) und einem runden Such-Knopf. Der große Titel wird beim Scrollen zur schmalen Kopfzeile; das Profilbild oben rechts öffnet das Konto-Sheet (Veranstaltung wechseln, Dokumente, Einstellungen, Abmelden); die Veranstaltung steht nur noch als Kicker auf der Übersicht. Tickets sind der zweite Reiter unter Nachrichten. Die Nennungsliste ist eine gruppierte Liste mit Status-Pille, „Fehlt: …“ als Text und Chevron statt Symbolen und „…“ je Zeile (die Symbol-Legende entfällt); Chips haben einen Rahmen, aktive Filter sind gefüllt mit ×. „Nachricht an die angezeigten Nennungen“, Auswählen, Drucken und Druckeinstellungen liegen im Listenmenü „…“ neben dem Titel; im Auswahlmodus ersetzt eine Sammelleiste („Zulassen“, „Nachricht“, „Drucken“) die Leiste. Das Nennungsdetail zeigt Kopf mit Status, „Was fehlt“ als antippbare Liste und eine Aktionsleiste mit einer kontextabhängigen Hauptaktion (zum Beispiel „Unterlagen anfordern“) und „Aktionen“. Sheets sind deckend, nur der Hintergrund blendet ein; Ziele sind mindestens 44 px, die Handy-Farben sind ausschließlich kühl. Desktop und Tablet bleiben unverändert; Zahlungen, Übersicht, Nachrichten und Einstellungen bekommen in Teil 2 ihre Inhalte. (Teil von #316)
- **Übersicht neu:** Die Übersicht beantwortet in fester Reihenfolge, wo ihr steht, was heute zu tun ist und wie es läuft. Eine Phasenleiste (Vorbereitung, Nennung offen, Nennschluss, Veranstaltung, Abschluss, Archiv) zeigt den nächsten Termin, etwa „Nennschluss in 12 Tagen“. „Heute zu tun“ ist die einzige Aufgabenliste, nach Art gruppiert (Zu prüfen, Änderungsanfragen, Unterlagen prüfen, Zahlungen, Freigaben), mit höchstens fünf Einträgen je Gruppe, „Alle anzeigen“, Sammelaktion und Sprung in die gefilterte Nennungsliste. Die Kennzahlen richten sich nach der Phase: Einrichtungs-Checkliste in der Vorbereitung; Nennungen gegenüber Plätzen, Geld, Unterlagen in Prozent und Nennungseingang der letzten 14 Tage bei offener Nennung; Startbereitschaft („x von y“ mit Restliste) nach Nennschluss und während der Veranstaltung; offene Posten, offene Erstattungen und Löschfrist beim Abschluss. Die Klassenbelegung zeigt Warteliste und Gebühren je Klasse und enthält die Statusverteilung als eine Zeile. Die bisherigen doppelten Blöcke (Warnungen, vier Kennzahlen, Statusverteilung, Vorbereitungs-Hinweis) sind darin aufgegangen. (#286)

- **Breaking/Datenschutz – Teilnehmer-Gedächtnis (Migration 0072):** Gesundheitsdaten (Blutgruppe, Notfallkontakt) und Beifahrer werden **unwiderruflich** aus bestehenden Memory-Kopien gelöscht; es gibt dafür keine eigene Einwilligung. Bestehende Einwilligungen bleiben gültig, wenn sie sich eindeutig genau einer Person der Organisation zuordnen lassen (ihre Person wird in der Migration als Inhaberin eingetragen); der übrige nichtmedizinische Inhalt bleibt erhalten. Einwilligungen, die keiner oder mehreren Personen gehören (gemeinsam genutzte Adresse, gelöschte Person), werden geschlossen und ihre Memory-Daten gelöscht – diese Teilnehmenden müssen neu einwilligen. Vor dem Update ein Backup anlegen ([Backup und Restore](docs/self-hosting/backup-restore.md)). Die Aufbewahrung ist jetzt auf 365–1095 Tage begrenzt; Werte außerhalb davon in `PARTICIPANT_MEMORY_RETENTION_*` werden beim Start auf die Grenze gesetzt und im Log gemeldet, der Start schlägt nicht fehl. (#280)
- **Archiv bleibt buchbar:** Archivierte Veranstaltungen sind für Betriebsdaten schreibgeschützt, die Buchhaltung läuft weiter: verspätete Zahlungen, Stripe-Ereignisse, manuelle Zahlungen, Erstattungen und Korrekturen werden auch nach der Archivierung gebucht; eine verspätet gebuchte Zahlung erscheint im Veranstaltungsprotokoll. Neue Online-Zahlungen können im Archiv nicht mehr gestartet werden. (#280)

- **Systemmails:** Nennbestätigungen, Bestätigungslinks, Status- und Nachrichtenmails
  einschließlich Zahlungserinnerungen sowie Teilnehmer-Gedächtnis verwenden ein
  gemeinsames, mobil lesbares Layout mit Vereinslogo und -farbe, Infoblock und
  gut bedienbaren Aktionslinks. Team-Einladungen und Anmeldecodes bleiben im
  NENNBOX-Design. Alle Mails enthalten eine Textalternative; Vereinskontakt und
  konfigurierte Impressums-/Datenschutzlinks stehen im Fuß.
  ([#260](https://github.com/vinzenzgeisler/nennbox/pull/260))

- **Anmeldung:** Community braucht kein Keycloak mehr. Keycloak ist aus
  Docker-Compose, Startskript, Restore und Tests entfernt. Ein externer
  OIDC-Anbieter bleibt als optionaler Altweg (`OIDC_PROVIDER=oidc`) möglich.
  Bestehende Installationen mit OIDC-Mitgliedschaften werden nicht automatisch
  umgestellt. ([#254](https://github.com/vinzenzgeisler/nennbox/pull/254))
- **Warteliste:** Wartelistenplätze erzeugen noch kein Startgeld. Erst das Nachrücken
  aktiviert den ursprünglichen Tarif.
  ([#253](https://github.com/vinzenzgeisler/nennbox/pull/253))
- **CSV-Export:** Deutsche Spaltennamen und Statusbezeichnungen, Beträge mit
  Komma, UTF-8 mit BOM für Excel.
  ([#253](https://github.com/vinzenzgeisler/nennbox/pull/253))
- **Zahlungsübersicht:** Abgesagte oder abgelehnte Nennungsgruppen mit offener
  Rückzahlung zeigen nicht mehr „Bezahlt“. Zahlungserinnerungen gehen nicht mehr an
  abgelehnte, abgesagte oder wartende Nennungen.
  ([#253](https://github.com/vinzenzgeisler/nennbox/pull/253))
- **Nennungsliste:** Der Warnungsfilter sitzt im Filter-Panel und erscheint als
  entfernbarer Chip („Mit Warnungen“ bzw. „Ohne Warnungen“).
  ([#256](https://github.com/vinzenzgeisler/nennbox/pull/256))
- **Nennformular:** Das Layout folgt der freigegebenen Designvorlage (Schrittleiste,
  Zusammenfassung, Formularbreite). Auf Tablets erscheint die Zusammenfassung als
  aufklappbares Blatt. Nennablauf, Entwürfe und Zahlung sind unverändert.
  ([#257](https://github.com/vinzenzgeisler/nennbox/pull/257))
- **Einstellungen:** „Nennungsablauf“ steht nicht mehr in der Hauptnavigation,
  sondern in den Veranstaltungseinstellungen.
  ([#258](https://github.com/vinzenzgeisler/nennbox/pull/258))

### Fixed

- Handy: Rechnungsdaten mit kleinem Chevron im gemeinsamen Raster; Offene Posten ohne sichtbares Zeilenmenü und mit einzeiligen Namen. Hauptaktionen bleiben deckend, Aufgaben-Metadaten vollständig lesbar und Nachrichtenfelder oberhalb der Aktionsleiste erreichbar. Anmeldung mit transparentem Logo und normalem Feldlabel; Desktop unverändert (#329).

- Kontoauszug: Tatsächliche Rücküberweisungen geben einen verbuchten Eingang nicht erneut zur Buchung frei (#314).

- **Handy-Verwaltung:** Der Zurück-Knopf des Browsers (besonders auf dem iPhone) schließt jetzt ein geöffnetes Sheet, statt die Seite zu verlassen. Im Empfänger-Sheet der Nachrichten erscheint die Überschrift nur noch einmal, und im Antwort-Formular der Tickets heißt die Auswahl „Art der Antwort“ statt wie das Textfeld „Nachricht“. Die Nennungsliste erklärt ihre „fehlt“-Symbole unter „Symbole erklären“. (#310)

- **Arbeitskorb:** Die Aufgabe „Warteliste nachrücken“ zeigt bei Klassen ohne Teilnehmerlimit nicht mehr „Infinity freie Klassenplätze“, sondern „Klasse ohne Teilnehmerlimit – Nachrücken möglich“. (#303)

- **Zahlungsbereich:** Eine Rechnung auf einer archivierten Veranstaltung lässt sich nicht mehr stornieren; statt eines Serverfehlers erscheint der Hinweis, dass die Veranstaltung archiviert ist. Später eingegangene Zahlungen lassen sich dort weiterhin buchen. Fehlermeldungen beim Buchen, Stornieren und bei Erstattungen sind genauer („nicht gefunden“, ungültige Eingaben, Zustand geändert), und wer bucht, sieht sofort, wenn eine andere Kassenkraft die Rechnung inzwischen bezahlt oder storniert hat. (#297, #300)

- **Dokumentation:** Die Architekturübersicht trennt historische Entscheidungen, bereits vorhandene Funktionen und offene Arbeiten klarer; alle sechs Architekturentscheidungen sind vollständig verlinkt. (#296)

- **Persönlicher Link und Teilnehmerzugang hinter HTTPS-Proxy:** Hinter einem
  TLS-beendenden Proxy (Caddy im Docker-Stack, Vorschau-Umgebungen) lehnte die
  Origin-Prüfung der öffentlichen Portal-Routen den https-Origin des Browsers ab,
  weil die API nur die weitergereichte http-Anfrage sah; der persönliche Link
  meldete „Link nicht verfügbar“. Eine gemeinsame, getestete Prüfung vergleicht
  jetzt mit `CANONICAL_BASE_URL`; ohne sie zählen `X-Forwarded-Proto/-Host` nur von
  Proxys aus `TRUSTED_PROXIES`. Die Sitzungs-Cookies tragen hinter dem Proxy nun
  auch `Secure`. Betrifft Fahrerportal (Link anfordern, einlösen, abmelden,
  Änderungen, Dokumente, Zahlung) und Teilnehmergedächtnis ([#279](https://github.com/vinzenzgeisler/nennbox/pull/279)).
- **Navigation:** Die linke Seitenleiste bleibt auf Desktop und Tablet beim Scrollen
  fixiert und ist immer so hoch wie das Fenster, auch auf langen Seiten wie
  Einstellungen (#266).
- **Veranstaltung einrichten:** Eingaben warten auf den vollständig geladenen
  Entwurf; Veranstalter- und Zahlungsangaben gehen beim Öffnen nicht durch eine
  verspätete Ladeantwort verloren. Englische Teilnahmebedingungen bleiben nach
  dem Entfernen der deutschen Fassung erhalten (#264).

- **Community-Demo:** Beispiel-Unterlagen lassen sich als lesbare PDF öffnen und
  zeigen Teilnehmer, Veranstaltung und Demo-Hinweis. Ein erneuter Seed repariert
  alte defekte Platzhalter, ohne neuere oder eigene Uploads zu ersetzen (#265).

- **Ablauf:** Verbindliche Revisions- und Vorschauprüfung verhindert veraltete
  Aktivierungen, auch bei gleicher Nennungsanzahl. Unveränderte historische
  Standardabläufe werden revisionssicher von „Angenommen“ auf „Zugelassen“
  aktualisiert; eigene Abläufe bleiben erhalten (#262).

- **Nennungsliste:** Die Auswahl-Checkbox klebt nicht mehr am Vorschaubild, die
  Sammelleiste ist wieder lesbar (dunkel statt weiß auf weiß), das Suchfeld zeigt
  nur noch ein Symbol. ([#256](https://github.com/vinzenzgeisler/nennbox/pull/256))
- **Zahlung:** Die Erstattungs-ID des Providers wird vor der Buchung gesichert;
  steckengebliebene Erstattungen werden angezeigt.
  ([#251](https://github.com/vinzenzgeisler/nennbox/pull/251))
- **Warteliste:** Die fehlende Registrierung der Wartelisten-Migration ist
  nachgeholt. ([#253](https://github.com/vinzenzgeisler/nennbox/pull/253))
- **Anmeldung:** Parallele Anfragen eines Browsers erhielten sporadisch einen
  401-Fehler. ([#254](https://github.com/vinzenzgeisler/nennbox/pull/254))
- **Rundmail:** Zeilenumbrüche bleiben im Text- und HTML-Teil erhalten.
  ([#255](https://github.com/vinzenzgeisler/nennbox/pull/255))

### Security

- **Exportprotokoll:** CSV-Exporte nur für Administratoren; pseudonyme Anforderungs- und Downloadnachweise bleiben auch nach der Teilnehmerlöschung erhalten. (#280)

- **Anmeldung:** Mail-Codes werden nur als Hash gespeichert, gelten einmal und
  erlauben höchstens fünf Versuche. Sessions liegen im `__Host-`-Cookie mit
  Origin-Prüfung, Ratenbegrenzung je IP und je Adresse. Antworten verraten nicht,
  ob ein Konto existiert. Rechte ergeben sich nur aus Berechtigungen der
  Mitgliedschaft. ([#254](https://github.com/vinzenzgeisler/nennbox/pull/254))
- **Ersteinrichtung:** `/setup` funktioniert nur, solange es noch keine
  Mitgliedschaft gibt, und braucht das einmalige `SETUP_TOKEN`.
  ([#254](https://github.com/vinzenzgeisler/nennbox/pull/254))
- **Zahlung:** Stripe-Schlüssel stehen nie in der Datenbank, nur in der Umgebung
  oder in Secret-Dateien. Webhooks werden per Signatur geprüft.
  ([#251](https://github.com/vinzenzgeisler/nennbox/pull/251))
- **Docker-Backup und -Restore:** Ein Backup wird zuerst in ein `.partial`-Verzeichnis
  geschrieben, geprüft (Dump lesbar, Archiv lesbar, Prüfsummen, Manifest mit
  Schema-Stand) und erst dann atomar umbenannt; ein vorhandenes Backup wird nie
  überschrieben. Der Restore prüft das Backup vollständig, lädt es zur Probe in
  Wegwerf-Container, sichert den aktuellen Zustand nach `backups/pre-restore-…`,
  verlangt die Eingabe des Projektnamens und stellt bei einem Fehler den
  gesicherten Zustand wieder her. Optional verschlüsselt `age` die Backups.
  Vorher konnte ein beschädigtes Backup die Produktionsdaten zerstören.
  ([#263](https://github.com/vinzenzgeisler/nennbox/pull/263))
- **Docker-Härtung:** Container ohne Linux-Capabilities und mit `no-new-privileges`
  (API, Worker und Caddy zusätzlich mit schreibgeschütztem Root-Dateisystem),
  Basis-Images per Digest gepinnt, Caddy mit fester Adresse, der die API allein
  vertraut (`NENNBOX_SUBNET`/`NENNBOX_CADDY_IP` einstellbar), Upload-Limit,
  Timeouts und `Permissions-Policy` am Rand, leere Geheimnis-Dateien werden
  neu erzeugt.
  ([#263](https://github.com/vinzenzgeisler/nennbox/pull/263))
- **Mail:** SMTP auf Port 587 verlangt STARTTLS (TLS 1.2+); fehlt es, wird nicht
  gesendet, statt Zugangsdaten im Klartext zu übertragen. Für Mailpit in der
  Entwicklung gibt es `SMTP_ALLOW_INSECURE=true`, nur für `mailpit`, `localhost`
  und Loopback zulässig.
  ([#263](https://github.com/vinzenzgeisler/nennbox/pull/263))
- **Release-Veröffentlichung:** Images werden nur für einen exakten
  `vX.Y.Z`-Tag auf `main` mit grüner CI (inkl. Docker- und Community-Smoke)
  gebaut; die Actions sind per Commit-SHA gepinnt, Dependabot hält Images und Actions
  aktuell. ([#263](https://github.com/vinzenzgeisler/nennbox/pull/263))

[Unreleased]: https://github.com/vinzenzgeisler/nennbox/commits/main
