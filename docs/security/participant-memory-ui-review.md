# Teilnehmer-Gedächtnis · defensive Prüfung #401

Part of #401; Nachweise für die Sicherheitsprüfung #390. Bestehende Schutztests und
Erwartungen bleiben unverändert. Backend #245 wird weiterverwendet, nicht ersetzt.

## Schnitt A: belegte Lücken und Behebung

Vorhanden: tokengebundener Mail-Zugang, Einwilligung mit versioniertem Text/Hash,
eigene Personenbindung, Capture, Take, Organisationsschalter, Aufräumjob,
Teilnehmer-/Administratorlöschung und Widerruf in den bestehenden
typisierten Gedächtnis-Repositories und Routen.

- Sitzungs-GET, take, consent und revoke hatten kein eigenes Ratenbudget.
  Gemeinsames Budget: 60/Minute je Organisation/Client und zusätzlich 30/Minute
  je Sitzung/Client, auch für den neuen Verwaltungsread; 429 mit Retry-After,
  503 bei Limiter-Ausfall. Keine rohen Bearer in den Limiter-Schlüsseln.
- Verification-Capture wartete unbeschränkt auf Gedächtnissperren. Der bestehende
  Savepoint setzt nun 250 ms lock_timeout und stellt den Elternwert wieder her.
  Fehler des Komfort-Abgleichs rollen nicht die erfolgreiche Verifizierung zurück.
- view, take, grant und revoke ignorierten den Request-Mandanten im Adapter.
  Widersprüchliche Request-/Identitätsorganisationen werden vor DB-Zugriff verworfen.
- Eine später gemeinsam genutzte Adresse konnte trotz leerem Angebot den früheren
  Einwilligungsstatus sehen. Öffentliche view-Route und manage geben dann denselben neutralen Zustand
  wie ohne nutzbare Einwilligung zurück, ohne Personen- oder Shared-Flag.
- Die bestehende view verlangt ein offenes Ziel-Event. Der neue Read
  GET /public/participant-memory/manage nutzt ausschließlich die eigene
  Gedächtnissitzung und bleibt auch ohne offenes Event für Widerruf erreichbar.
  Er liefert nur Einwilligung, tatsächliche Frist und eigene Fahrzeugüberschriften;
  keine Roh-Identifikatoren, Gesundheits- oder Drittdaten und keine Take-Berechtigung.
- Mehrfach-Dokumentübernahme konnte nach einem späteren ungültigen Verweis die
  ersten Anhänge zurücklassen. Die bestehende Transaktion wird jetzt vollständig
  zurückgerollt. Ein neuer Regressionstest prüft den unveränderten Zielbestand.
- Logout erhält denselben Same-Origin-Schutz wie andere Mutationen.

## Harte Anforderungen

| Anforderung | Ergebnis / Beleg | Fix / Test |
| --- | --- | --- |
| Strikt je Organisation | erfüllt: participant-memory-manage.ts:25, participant-memory-view.ts:159 und participant-memory-consent.ts:171/220 | Neue Zwei-Org-Tests in participant-memory-hardening.integration.test.ts und participant-memory-manage.integration.test.ts; gleicher Mailwert in beiden Vereinen, gekreuzte Identitäten abgewiesen. |
| Geteilte Adresse, keine Übernahme/kein Bekanntheitshinweis | erfüllt: packages/api/src/routes/participant-memory.ts:249; participant-memory-manage.ts:32/55 | Gleiche neutrale Linkantwort bleibt bestehend; Shared- und spätere Shared-Regressionen, keine Personenauswahl oder Shared-Marker. |
| Eigener Zweck/eigene Einwilligung, ohne Gesundheitsdaten | erfüllt: participant-memory-consent.ts:166; bestehende Capture-Allowlist | Explizite aktuelle Wortlautversion; getrennte Cookie-Zwecke; neue Management-Datenform enthält nur Fahrzeugtitel. Tests prüfen No-Consent/No-Health. |
| Vollständiges Löschen der Gedächtniskopien | erfüllt: participant-memory-consent.ts:216 und bestehendes purgeParticipant/closeConsent | Test mit gespeichertem Profil, Fahrzeug und Dokumentverweis prüft alle vier Kopientabellen leer, Einwilligung ohne Klartextadresse/Personenbindung, Bestandsnennung und zweiter Verein unverändert. Kurzlebige Zugangsmetadaten und gesetzlicher Hash-Nachweis folgen weiterhin der dokumentierten separaten Frist. |
| Standard AUS, nur Verein aktiviert | erfüllt: participant-memory-consent.ts:70/107 | Bestehende Admin-Berechtigung unverändert; neuer Off-by-default/No-Consent-Test. |
| Aufbewahrung 3–36 Monate, Standard 12 | **nicht erfüllt; Schnitt C offen**: packages/core/src/participant-memory.ts:11 und unveränderte Tests :12/16 | Bestand und abgenommene Entwurfsquelle verwenden 365–1095 Tage, Standard 730. Auftrag verlangt dagegen 3–36/12. Keine Schutz-Erwartung geändert, keine erfundene 12-Monats-Anzeige. Erfordert gesonderten abgeglichenen Frist-/Wortlaut-/Migrationsauftrag. |
| Audit-Protokoll | erfüllt für Einwilligung/Widerruf/Löschung: participant-memory-consent.ts:193 und bestehendes closeConsent | Regression prüft Version, Endgrund, Endzeit und organisationsgebundenen Hash ohne Klartextadresse. Ein Verlauf der Vereinseinstellung ist Teil des offenen Schnitts C. |

Die Dateinamen ohne Präfix liegen unter packages/adapter-postgres/src.

## Gezielte Prüfung

- Neue API-Tests: participant-memory-budget.test.ts, participant-memory-manage.test.ts.
  Bestehende participant-memory.test.ts unverändert ebenfalls geprüft.
- Neue DB-Specs: participant-memory-hardening.integration.test.ts (5),
  participant-memory-manage.integration.test.ts (6): **11/11 grün**.
- DB-Lauf ausschließlich mit ~/Developer/msc/tools/integration-test.sh; die
  Dateiauswahl seines find-Aufrufs wurde durch eine auf diese zwei Dateien
  beschränkte Shellfunktion gefiltert. Container-/Migrationslebenszyklus unverändert.
  Keine vollständige Integration-Suite gestartet.
- Neue öffentliche Verträge inklusive Vertragstests. Absichtlich ergänzte Exporte
  werden im bestehenden Public-Export-Snapshot gepflegt.
- Pre-push nutzt den vorhandenen NENNBOX_TEST_FILES-Filter. Keine Hooks umgangen,
  keine Test-/Lint-Ausnahmen und keine bestehenden Sicherheits-Assertions geändert.

## Offene Folgepunkte

Schnitt B ergänzt die Oberfläche, aber führt Portal- und Gedächtnissitzungen nicht
stillschweigend zusammen. Der bestehende Portal-/Verification-Zugang erzeugt
keinen Gedächtnis-Cookie; für die getrennte freiwillige Verarbeitung bleibt der
vorhandene persönliche Gedächtnis-Mail-Link notwendig. Keine Gruppenadresse wird
als Nachweis einer Einzelperson verwendet. Unterlagen brauchen eine eigene,
bestätigte Zielnennung; offene/unbestätigte Formulare erhalten keine Dateianhänge.

Schnitt C (Vereinssteuerung, Admin-Löschoberfläche und Fristabgleich) bleibt offen.
Outbox-Aufbewahrung folgt unverändert dem allgemeinen Mail-Löschbetrieb. Der
bestehende Löschlink-Vergleich wird nicht verändert.

### CI-Vertragskorrektur vor Review

Der erste API-CI-Lauf fand eine echte Regression, keinen #392-Flake: die
unveränderte Scope-Spec erwartet bei später geteilter Adresse weiterhin den
privaten erteilten Einwilligungsstatus bei leerem Angebot. Der Adaptervertrag
wurde erhalten; allein die öffentliche Vorschau maskiert bei fehlendem Angebot
Status und Datum neutral. Die neue HTTP-Regression schützt diese Grenze.
Gezielte Nachprüfung: 47 API-Tests und 15 DB-Tests (11 neue plus die 4 Fälle der
unveränderten betroffenen Scope-Spec) grün. Keine Sicherheitserwartung geändert.
