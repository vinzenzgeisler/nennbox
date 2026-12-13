## Teilnehmerbereich Community 1.0

Closes #278

### Umsetzung
- R3: Download eigener Zahlungsbelege über den bestehenden PDF-Generator, mandanten-/gruppengebunden. Bestehende Wartelistenangebote sichtbar, kein erfundener Annahme-Endpunkt; Bestätigung erfolgt über das Nennbüro.
- R6: klare Hinweise bei Absage, Rückzug, Veranstaltungsende und Archiv; nur zulässige Aktionen. Eingeschränkter Löschzugang bleibt ohne Nennungs-/Zahlungsdaten.
- R7: serverseitiger Freigabefilter vor Paginierung, Listenreiter und Sammelsicht mit bestehenden Einzelentscheidungen und mobilen #316-Bausteinen.
- Security P3: Mindestantwortdauer für POST /request, Neuversand-Drossel je Adresse, bestehende Widerruf-/Linkregeln beibehalten, XFF-Negativtest und UI für Löschfehler 429/503.
- Kein neues Teilnehmer-Identitätssystem, keine Migrationen.

### Bewusst 1.1
Adressweite Übersicht verschiedener Gruppen/Veranstaltungen: Das bestehende Portal autorisiert Nenngruppen, nicht die Adresse als eigenes Identitätssubjekt. Eine automatische Vereinigung würde Berechtigungsgrenzen verändern. Mehrere Starts innerhalb der bestehenden Gruppe bleiben bereits zugänglich.

### Prüfung
Gezielte Portal-, Beleg-, Security- und Freigabe-Tests bestanden. Vollständige Integration, regulärer pre-push-Hook, isolierte Browser-Suite und responsive Bildabnahme laufen noch. Frühere Pushversuche wurden regulär vom Hook abgebrochen (Dateilängengrenze inzwischen korrigiert; anschließend Lint vom Host beendet). Keine Hooks umgangen und keine Erwartungen zum Grünmachen abgeschwächt.

Geänderte bestehende Erwartung: Die Freigabe-Verknüpfung aus „Heute zu tun“ enthält nun `pendingChanges=true`, damit sie die tatsächliche serverseitige Warteschlange statt der ungefilterten Liste öffnet.

### Begründete Testkorrekturen aus dem vollständigen Lauf
- Portalstatus: `seedPaths` öffnet das persistierte Event per SQL, behält aber das ursprüngliche Draft-Objekt. Der neue Vergleich erwartet deshalb ausdrücklich `open` statt der veralteten Fixture-Eigenschaft; Produktverhalten unverändert.
- Shared-Rate-Limit: sechs zusammenhängende Requests von einem eigenen Peer statt Zählen über den gesamten langen Integrationsfall. Der siebte Request muss unverändert 429 liefern; PostgreSQL-Limiter bleibt im Test.
- CSV-Browserprüfung: vorhandenen Zahlungsempfänger-Setup-Baustein ergänzen, wie im Kontoabgleich. Keine Sicherheits- oder UI-Erwartung entfernt/geändert.
- Sortierungs-Regression: Auswahl anhand des zugehörigen Labels statt `select[3]`, weil der neue Freigabefilter die DOM-Position verschiebt. Erwarteter Callback und Sortierschlüssel bleiben unverändert.
