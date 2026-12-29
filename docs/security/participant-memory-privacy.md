# Teilnehmer-Gedächtnis: Datenschutz

Das Gedächtnis ist ein eigener, freiwilliger Zweck für spätere Nennungen beim
selben Verein. Es ist nicht Teil der Aufbewahrung einer einzelnen Veranstaltung.

## Eigene Einwilligung und Identität

Nur die Person mit einer eindeutig zugeordneten eigenen, verifizierten Adresse
kann einwilligen. Eine Gruppen-Kontaktadresse ist kein Nachweis, dass Daten aller
Gruppenmitglieder dieser Person gehören. Mehrdeutige Adressen erhalten keine
Einwilligung und kein Angebot. Nach Auflösung der Mehrdeutigkeit ist eine eigene
Einwilligung erforderlich.

Die Einwilligung bindet die eigene Person an die Adresse. Neue Textversionen
verlangen eine neue Einwilligung. Nach veranstaltungsbedingter Anonymisierung
bleibt der unabhängig eingewilligte Bestand über einen erneut bestätigten
E-Mail-Zugang erreichbar. Eine neue Zuordnung derselben Adresse zu einer anderen
Person sperrt das Angebot.

Organisationen sind strikt getrennt, auch bei derselben E-Mail-Adresse.

## Datenumfang

Gespeichert werden eigene nicht gesundheitsbezogene Fahrerdaten (Name,
Geburtsdatum, Land, Telefon, Adresse, Lizenz), genannte Fahrzeuge und gültige,
geprüfte Unterlagen. Quellen sind verifizierte, nicht gelöschte eigene Nennungen
innerhalb des Erfassungszeitraums.

Blutgruppe und Notfallkontakte werden nicht in das Gedächtnis übernommen oder
angeboten. Es gibt keine gesonderte Gesundheits- oder Dritteinwilligung.
Beifahrer werden deshalb ebenfalls nicht kopiert, auch nicht als Name/E-Mail-
Verweis. Vorhandene Altkopien dieser Felder werden beim Abgleich und im
Aufräumschritt entfernt.

Unterlagen sind Verweise auf vorhandene Dateien; es entsteht keine zweite
Dateikopie. Abgelehnte Quellen werden nicht angeboten. Bei einer unabhängig
eingewilligten, durch Veranstaltungsaufbewahrung entfernten Quelle bleibt die
Gedächtniskopie gültig. Ein aktiver Dokumenttyp und die Gültigkeit am Ende der
neuen Veranstaltung sind weiterhin Voraussetzung. Übernahme erzeugt eine
ungeprüfte Unterlage der eigenen bestätigten Zielnennung.

## Verbindliche Inaktivitätsfrist

Administratoren mit organization:update verwalten den vereinsweiten Schalter
unter Einstellungen → Nennung & Teilnehmer → Teilnehmer-Gedächtnis. Ohne
Einstellung ist das Angebot ausgeschaltet. Lesen und Schreiben sind an den
authentifizierten Verein gebunden. Änderungen an Schalter oder Frist werden im
Organisations-Audit mit Akteur, Zeitpunkt und Vorher-/Nachherwerten gespeichert;
reine Wiederholungen erzeugen keinen Änderungseintrag. Keine Option erlaubt
Gesundheitsdaten, Drittdaten oder organisationsübergreifenden Zugriff.

Die Auswahl 12/18/24/30/36 Monate entspricht 365/548/730/913/1095 Tagen.
Engere Installationsgrenzen begrenzen die Auswahl. Individuelle vorhandene
Tageswerte bleiben beim Speichern anderer Änderungen erhalten.

Neue Einwilligungen halten die zu diesem Zeitpunkt wirksame Frist fest.
Änderungen der Vereinseinstellung ändern bestehende Einwilligungen oder ihre
Löschfristen nicht und stellen gelöschte Angaben nicht wieder her. Auch eine
erneute Nutzung setzt nur den Nutzungsanker, nicht die vereinbarte Frist neu.
Migration 0093 markiert Alt-Einwilligungen ohne Frist-Snapshot mit Null. Diese
verwenden weiterhin die bisher wirksame Vereins-/Installationsfrist, niemals
eine unbegrenzte Aufbewahrung. Vor jeder Vereinsänderung wird diese wirksame
Altfrist atomar festgehalten. Dadurch bleibt auch ein abweichender
Installationsstandard erhalten, den eine SQL-Migration nicht kennen kann.
Bestehende Widerrufe und Löschungen bleiben erhalten.

Standard: 730 Tage (24 Monate). Konfigurierbar: 365 bis 1095 Tage
(12 bis 36 Monate). Die vorhandene Konfiguration und API verwenden Tage.
Null bedeutet Standard, nicht unbegrenzt. Die Frist ist nicht abschaltbar; Null als Organisationswahl nutzt den Standard. Nulltage, negative,
gebrochene und unzulässige Grenzen werden abgewiesen.

Der Zeitanker ist die letzte Nutzung der aktiven Einwilligung, nicht das Alter
jeder einzelnen Datei. Erteilung, erfolgreiche erneute Anmeldung am Gedächtnis
und Übernahme sowie Bestätigung einer neuen eigenen Nennung zählen als Nutzung. Eine reine Linkanforderung, fehlgeschlagene
Übernahme oder fremde Nutzung verlängert nichts. Ablauf wird bereits beim Lesen
geprüft, nicht erst beim stündlichen Aufräumen. Eine abgelaufene Einwilligung
kann nicht durch Einlösen eines alten Links wiederbelebt werden.

Der Worker löscht alle Kopien eines inaktiven Teilnehmers zusammen. Die
Organisation wird unter den bestehenden Gedächtnissperren atomar bearbeitet;
andere Organisationen bleiben unabhängig.

## Veranstaltungsende und Löschen

Beide Aufbewahrungsphasen und das endgültige Löschen einer Veranstaltung
ermitteln betroffene Kontakte, eigene Personen und Dokumentverweise vor der
Zerstörung der Quellenzuordnung. Quelllöschung und Abgleich werden in derselben
Transaktion unter den Gedächtnissperren ausgeführt.

Nur gültig separat eingewilligte eigene nicht gesundheitsbezogene Kopien dürfen
bestehen bleiben. Ohne diese Einwilligung verschwinden Profil, Fahrzeug,
Beifahrer und Dokumentverweise. Dadurch blockieren verwaiste Gedächtnisverweise
nicht die dauerhafte Dateilöschung. Ältere Quellen überschreiben keine neueren
Bestände. Gesundheits- und ungesondert eingewilligte Drittdaten bleiben nicht
zurück. Auch eine gültige Gedächtniseinwilligung ist keine Gesundheitsausnahme.

Die normale explizite Löschung einer Nennung, Person oder eines Fahrzeugs
gleicht weiterhin die betroffenen Quellen ab. Ein Widerruf, Teilnehmerlöschlink,
Administratorlöschung oder Abschalten der Funktion löscht den Gedächtnisbestand
sofort. Bestehende Nennungen werden durch einen reinen Gedächtniswiderruf nicht
geändert.

## Einwilligungsnachweis und Zugang

Je Einwilligung werden Version/Hash des Textes und Erteilungs-/Endzeit geführt.
Nur während der aktiven Einwilligung bestehen Klartextadresse, Personenbindung
und Nutzungszeit. Nach Ende werden Adresse und Personenbindung entfernt; der
organisationsgebundene HMAC bleibt 1095 Tage als Nachweis, ebenso der
Administrator-Löschnachweis ohne Klartextadresse.

Zugangs- und Löschanforderungen antworten gleichförmig und werden vom Worker
asynchron entschieden. Pro Adresse/Zweck höchstens ein Link pro Minute.
Zugang: 30 Minuten, Sitzung: 60 Minuten, Löschlink: 24 Stunden; Token sind
einmalig, zweck- und organisationsgebunden und nur gehasht gespeichert.
Linkanforderungen und abgelaufene Zugangsdaten werden nach einem Tag entfernt.
Der Worker benötigt TEAM_INVITATION_TOKEN_KEY, SMTP und die kanonische URL.

Öffentliche Routen unter /public/participant-memory bieten request,
delete-request, redeem, delete, logout, view, take, consent und consent/revoke.
Administratoren konfigurieren oder löschen unter /admin/participant-memory.
## Wie lange?

- Eigene Inaktivitätsfrist: **Standard 730 Tage (24 Monate)**, verbindlicher
  Bereich **365–1095 Tage (12–36 Monate)**; Schaltjahre verlängern sie nicht.
  Die drei Variablen `PARTICIPANT_MEMORY_RETENTION_DEFAULT_DAYS`,
  `PARTICIPANT_MEMORY_RETENTION_MINIMUM_DAYS` und
  `PARTICIPANT_MEMORY_RETENTION_MAXIMUM_DAYS` dürfen diesen Bereich nur
  einschränken. Null setzt die Vereinseinstellung auf den Standard zurück,
  schaltet die Frist aber niemals aus.
- Die Inaktivitätsfrist läuft ab der letzten erfolgreichen Memory-Nutzung
  (Zugangslink einlösen oder Daten übernehmen), nicht ab dem Alter jeder
  einzelnen Quellnennung. Abgelaufene Einwilligung liefert kein Angebot,
  auch bevor der Worker läuft.
- Bei Veranstaltungs-Erasure werden die betroffenen Adressen und die zugehörige
  Person vor dem Verlust der Nachschlagefelder ermittelt. Beide Löschphasen und
  Hard-Delete bereinigen Kopien atomar unter den Memory-Sperren. Ohne gültige
  eigene Einwilligung verschwinden die abgeleiteten Kopien und Dokumentverweise;
  mit gültiger Einwilligung dürfen die eigenen nichtmedizinischen Daten bis zur
  Memory-Frist bleiben. Neuere eigene Quellen werden dabei nicht überschrieben.
- Es gibt **keine Gesundheits-Memory-Einwilligung**. Blutgruppe und
  Notfallkontakte werden nicht mehr kopiert; ältere Kopien werden bei
  Gesundheitslöschung und im Aufräumlauf entfernt. Drittdaten von Beifahrern
  bleiben mangels eigenem Einwilligungsprozess ebenfalls nicht gespeichert.
- Der Worker-Task `participant_memory_cleanup` läuft stündlich (Minute 17),
  tenantgetrennt unter den Memory-Sperren. Nach Inaktivität löscht er den ganzen
  Bestand einschließlich Dokumentverweisen und schließt die Einwilligung.
- Ausschalten löscht den Vereinsbestand sofort; Widerruf löscht die eigenen
  Kopien und beendet die Einwilligung. Offene Links und Sitzungen werden
  ungültig. Eine neue Wortlautversion erfordert erneute ausdrückliche Zustimmung.
- Abgelaufene Links/Sitzungen und unbearbeitete Anfragen verschwinden nach
  einem Tag; Einwilligungs- und Löschprotokolle nach 1095 Tagen.

Die rechtlichen Standardannahmen, Backup-Ablauf und S3-Versionen stehen unter
[Datenschutz im Selbstbetrieb](../self-hosting/privacy.md).
