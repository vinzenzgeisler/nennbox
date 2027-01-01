# Eventgebundene Einstellungen: defensives Review (#469)

Stand: Backend-Teilschnitt; ergänzt [ADR 0007](../adr/0007-event-scoped-membership.md).
Die UI-Freigabe ist ausdrücklich **nicht abgeschlossen**. Nach dem vorgegebenen
Aufwandslimit bleibt dieser Draft beim Backend und seiner Rollenmatrix.

## Lese- und Schreibprojektion

Ein GET auf /admin/events/:eventId/registration-form-config liefert zusätzlich
zu den unveränderten Event-Overrides (config):

- inheritedConfig: validierte Vereinsvorgabe oder Produktstandard;
- effectiveConfig: bestehende Merge-Regel Verein → Veranstaltung.

Der Vereinswert ist ausschließlich eine geerbte Leseprojektion innerhalb der
zugewiesenen Veranstaltung. Daraus entsteht kein Vereinszugriff. Erst nach
Scope-, Rollen- und Existenzprüfung wird die Vererbung gelesen. PUT speichert
weiterhin nur Event-Overrides; ein leeres Objekt setzt diese auf Vererbung zurück.
Formularfelder, Teilnehmer-Änderungsrechte, Texte und Farben verwenden denselben
vorhandenen Event-Speicher. Repository-, Job-, Modul- und Sicherheitsverträge
sowie Schema/Migrationen bleiben unverändert.

## Review-Tabelle

| Kriterium | erfüllt / nicht erfüllt | Datei:Zeile | Fix | fehlender Test |
| --- | --- | --- | --- | --- |
| Zentrale, fail-closed Scope-Prüfung | erfüllt | packages/api/src/admin-event-scope.ts:172 | Unverändert vor allen Admin-Handlern; keine Ausnahme für die Projektion | keiner für diesen Schnitt; bestehende zentrale Matrix bleibt erhalten |
| Vereinsvererbung ohne Vereins-Endpunkt | erfüllt | packages/api/src/routes/registration.ts:67 | Event-GET liefert inheritedConfig und effectiveConfig additiv | Persistenter Vererbungs-Integrationstest mit echten Mitgliedszuordnungen |
| Nur Event-Ebene beschreibbar | erfüllt | packages/api/src/routes/registration.ts:93; packages/adapter-postgres/src/registration-settings.ts:111 | Bestehendes tenant-/eventgebundenes Update weiterverwenden; Rollenmatrix prüft Schreibziel und unveränderte Vereinswerte | Persistente Vorher-/Nachher-Prüfung beider Events und Audit-Datensatz |
| Fremde Veranstaltung und Vereinsaktionen verweigert | erfüllt | packages/api/src/event-config-scope.test.ts:129 | Alle kanonischen Rollen prüfen identische 404 und ausbleibende Speicheraufrufe | keiner auf HTTP-Unit-Ebene |
| Event-Nachrichtenvorlagen vs. Vereinsvorlagen | erfüllt (bestehende Nachrichtenfunktion) | packages/api/src/routes/messages.ts:57; packages/api/src/admin-event-scope.ts:151 | Matrix prüft Event-Vorlagen gemäß bestehender Rolle; Vereinsvorlagen bleiben gesperrt | Persistenter Test für Vorlagen-IDs verschiedener Events im Folgeabschnitt |
| UI lädt nur die Event-Projektion und versteckt nur Vereins-Ebene | nicht erfüllt | packages/app/src/features/registration/useRegistrationConfig.ts:94; packages/app/src/features/team/settingsIndex.ts:137 | Folgeschnitt: Event-Projektion statt Vereins-GET, Scope-Auswahl und Navigation rollengerecht freigeben | Hook-, Einstellungs- und Navigationstests sowie Bildabnahme durch Lead |
| Automatische Teilnehmermails / Vorlagen-Einstellungen eventisoliert | nicht erfüllt | packages/api/src/routes/participant-notification-settings.ts:9; packages/app/src/features/team/settingsIndex.ts:147 | Ausgelassen: Vereinskonfiguration, nicht mit Event-Nachrichtenvorlagen verwechseln; erst nach isolierter Persistenz und Verbraucherprüfung freigeben | Vererbung und ausschließlich eventlokale Wirkung automatischer Mails |
| Erscheinungsbild mit Objektverweisen | nicht erfüllt | packages/api/src/routes/appearance-assets.ts:49; packages/api/src/admin-event-scope.ts:137 | Ausgelassen: bestehender Storage kennt nur Vereinsbesitz; unklassifizierte Objekt-IDs bleiben fail-closed. Farben/Texte sind bereits Event-Overrides | Eventgebundener Objekt-Provenienzvertrag und Tests vor Upload-/Logo-Freigabe |
| Teilnehmer-Gedächtnis, Module und vereinsweite Sicherheit | erfüllt (weiter gesperrt) | packages/app/src/features/team/settingsIndex.ts:137 | Bewusst keine Öffnung und keine Vertragsänderung | keiner in diesem Schnitt |

## Prüfung und Rest-Schnitte

Neue gezielte Spec: packages/api/src/event-config-scope.test.ts (alle
kanonischen Rollen, Vererbung/Default, Event-Overrides inklusive Änderungsrechten
und Farbe, Reset, fehlendes Event, fremdes Event, Vereinsaktionen, Vorlagen).
Es wurden keine Datenbankdateien geändert; eine neue Migration ist nicht nötig.
Keine UI-Änderung, kein Browserlauf, keine Bildabnahme, kein Preview/Deploy.

Vor Abschluss von #469 müssen die nicht erfüllten Zeilen separat umgesetzt und
abgenommen werden. Dieser Draft darf das Issue bei einem späteren Merge des
Teilschnitts nicht irrtümlich als vollständig erledigt behandeln.
