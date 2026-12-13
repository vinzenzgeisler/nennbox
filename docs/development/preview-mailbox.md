# Anmeldecode und Teilnehmer-Link in der Vorschau

Reine Entwicklerhilfe, standardmäßig aus. Nicht für Produktivbetrieb,
Community-Verteilung oder Cloud. Die Mail läuft unverändert durch Outbox,
Worker und SMTP; nur der API-Server liest anschließend das lokale Mailpit.

Zusätzlich zur normalen lokalen SMTP-Konfiguration am API-Prozess setzen:

```sh
NENNBOX_STAGE=preview
NENNBOX_PREVIEW_MAILBOX_URL=http://127.0.0.1:8025
```

Der Worker benötigt diese Variablen nicht. Eine gesonderte Vorschau muss hinter
einem Zugangsschutz liegen (Owner-Preview: Google-Gate). Die Variablen werden
nicht in Docker-/Release-Konfigurationen gesetzt.

Nur HTTP(S)-Origins ohne Zugangsdaten, Pfad, Query oder Fragment sind erlaubt:
localhost, Loopback, private IPv4-Netze (10/8, 172.16/12, 192.168/16) und IPv6-ULA.
Öffentliche Adressen und DNS-Namen außer localhost werden abgelehnt; ebenso
Cloud und jede andere Stage. Redirects werden nicht verfolgt.

Bei aktiver Hilfe zeigt die Anmeldung „VORSCHAU“. Nach „Weiter“ erscheint
„Vorschau: Code … · übernehmen“; ein Tipp füllt das Feld und meldet an.
Unter my-entry erscheint nach dem Anfordern „Vorschau: Link öffnen“.
Die API gibt dazu ein zufälliges, zwei Minuten gültiges Anforderungs-Ticket
zurück. Es bindet Adresse und Zeitpunkt serverseitig an die ursprüngliche
Anforderung; die neuesten Mails vor diesem Zeitpunkt oder an andere Adressen
werden nie verwendet. Es wird nur die neueste passende Mail gelesen.
Ohne neue Mail bleibt der Hinweis verborgen, nach einer Minute endet das Polling.
Resend und Anmeldung behalten ihre bisherigen Ratenlimits.
Code, Link und Mailinhalt werden nicht geloggt und Antworten nicht gecacht.

Ohne Flag existiert POST /public/preview-mailbox nicht (404).
Zum Abschalten beide Variablen entfernen und API neu starten.
