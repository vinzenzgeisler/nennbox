# Erste lokale Testveranstaltung

Der [README-Schnellstart](../../README.md#nennbox-jetzt-lokal-nutzen-community-lokaler-stack)
startet die vollständige lokale Community-Alpha-Umgebung. Lasse dieses Terminal
geöffnet. Die folgende Einrichtung ist nur für diesen lokalen Teststack gedacht.

## 1. Veranstaltung in der Admin-App anlegen

Öffne zuerst den Ersteinrichtungs-Link aus der Startausgabe (`/setup#token=…`) und
richte den ersten Administrator mit E-Mail-Adresse und Code aus Mailpit ein.
Danach öffnest du <http://127.0.0.1:5173/app>. Auf einer frischen Installation führt
dich die App direkt zur geführten Einrichtung (Onboarding).

1. Trage Name, Link-Kürzel und Veranstaltungszeitraum ein.
2. Lege mindestens eine Klasse mit Kürzel und Startgeld an. Weitere Klassen kannst
du ergänzen.
3. Hinterlege die Teilnahmebedingungen, wenn du die Nennung öffnen willst.
4. Wähle **Speichern und Nennung öffnen**, um die Veranstaltung anzulegen und die
   Registrierung über den vorgesehenen Statusübergang zu öffnen. Mit **Entwurf
   speichern** bleibt sie geschlossen.
5. Kopiere den angezeigten öffentlichen Nennungslink. Er hat die Form
   `http://127.0.0.1:5173/events/<link-kürzel>/register`.

Die Konfiguration lässt sich in der Admin-App unter **Einrichten** fortsetzen.
Weitere Formularfelder und die Darstellung des Teilnehmerformulars bearbeitest du
unter **Einstellungen**. Das hinterlegte Startgeld wird als Preisdatensatz geführt. Eine Online-Zahlung
braucht zusätzlich die [Stripe-Einrichtung](../self-hosting/stripe-payments.md);
ohne sie zahlen Teilnehmende per Überweisung. Verwende für den lokalen Test keine echten
Teilnahmebedingungen oder personenbezogenen Daten.

## 2. Eine Nennung durchspielen

1. Öffne den Nennungslink. Trage Testdaten und eine Test-E-Mail ein, wähle die
   Klasse und ein Fahrzeug, bestätige die Bedingungen und sende ab.
2. Öffne <http://127.0.0.1:8025>. Suche die Mail an die eingetragene Adresse und
   öffne deren Bestätigungslink. Mailpit fängt die lokale SMTP-Zustellung ab;
   es wird keine externe E-Mail verschickt.
3. Öffne <http://127.0.0.1:5173/app>, wähle die Veranstaltung und öffne die
   Nennung. Prüfe die Angaben und führe eine Statusänderung mit Audit-Grund aus.

## Was bereits geht und was noch fehlt

| Funktion | Aktueller Weg |
| --- | --- |
| Anmeldung als Community-Admin | Browser: Ersteinrichtung per Link, danach E-Mail-Code (Mailpit) |
| Veranstaltung/Klassen/Startgeld/Einwilligung anlegen, Nennung öffnen | Admin-App unter **Einrichten** |
| Öffentliche Nennung und E-Mail-Bestätigung | Browser und Mailpit |
| PNG/JPEG/WebP als eigenes Formularfeld hochladen | Teilnehmerformular, nach Feldkonfiguration über die API |
| Hochgeladenes Bild herunterladen | Nennungsdetail im Admin-Browser |
| Nennungen suchen, ansehen und Status ändern | Admin-App |
| Zahlung manuell erfassen, Rückzahlung per Überweisung | Nennungsdetail, **Zahlung erfassen** (Admin, Kasse) |
| Online-Zahlung (eingebetteter Stripe Checkout) | Nach [Stripe-Einrichtung](../self-hosting/stripe-payments.md), sonst aus |
| Status-Mails an Teilnehmende | Automatisch; Vorlagen unter **Einstellungen** (Mailpit lokal) |
| CSV-Export | Admin-App, Bereich Dokumente; deutsche Spalten, Excel-tauglich |
| Dokumente der Nennung hochladen, prüfen, ablehnen | Teilnehmerformular, Fahrerportal und Nennungsdetail |
| Team einladen, Rollen vergeben | **Einstellungen › Team** |

Das Bildfeld ist in der Einrichtung nicht konfiguriert; die API dafür steht in der
[Formularkonfiguration](../architecture/public-registration.md). Der
automatisierte reale Browserablauf steht im
[Community-E2E-Test](../../packages/app/e2e/alpha-flow.spec.ts); dort sind
verbleibende UI-Lücken ausdrücklich als `fixme` markiert.

## Fehler beim Start

- **Docker/Compose nicht gefunden oder Daemon nicht erreichbar:** Docker starten,
  `docker compose version` und `docker info` prüfen. Unter Windows in WSL2 mit
  aktivierter Docker-Integration starten.
- **Port belegt:** Die im README gelisteten Ports freimachen. Nur den Vite-Port zu
  ändern reicht nicht, weil die Anmelde-Herkunft (`CANONICAL_BASE_URL`) fest auf den Vite-Port zeigt.
- **Keine Veranstaltung:** `/app` öffnen und die Veranstaltung dort einrichten;
  `npm run db:seed` legt nicht die passende Community-Konfiguration an.
- **Keine Bestätigungsmail:** Im Startterminal auf API-/Worker-Fehler achten und
  Mailpit prüfen. App, API und Worker müssen gleichzeitig laufen.
- **Code kommt nicht an:** In Mailpit nachsehen (Absender `noreply@nennbox.local`).
  Der Worker muss laufen; ein neuer Code macht den vorherigen ungültig. Es gibt kein
  Passwort, das man vergessen könnte.
- **Ersteinrichtung nicht mehr möglich:** Sobald der erste Administrator existiert,
  lehnt `/setup` jede Anfrage ab. Weitere Personen lädt dieser unter
  **Einstellungen › Team** ein.

## Daten und Betrieb

Ctrl+C im Startterminal stoppt die Dienste. Der nächste Aufruf von
`bash scripts/community-up.sh` verwendet die vorhandene Installation weiter.
`.community-local/` enthält lokale Schlüssel, das Einrichtungs-Token und Uploads;
das Docker-Volume enthält die PostgreSQL-Daten. Diese gehören zusammen
und dürfen für eine weiterzuverwendende Installation nicht verworfen werden.

Die Dienste sind an die Loopback-Adresse gebunden. Das Skript verwendet
Entwicklungsserver, lokales HTTP und Mailpit. Für LAN-/Internetbetrieb fehlen
unter anderem ein passender HTTPS-Betrieb, echte Mailzustellung und ein
getesteter Backup- und Wiederherstellungsweg. Der Schnellstart ist für lokales
Ausprobieren geeignet, nicht für produktives Hosting.
