# NENNBOX als App installieren (PWA)

Verwaltung und Teilnehmerbereich lassen sich wie eine App auf dem Handy oder
Desktop installieren: eigenes Icon, Start ohne Browserleiste. Es ist keine
App-Store-App; die Installation nutzt den Browser.

## Voraussetzungen

- **HTTPS ist Pflicht.** Browser erlauben Installation und Service Worker nur auf
  HTTPS-Adressen (und `localhost`). Der mitgelieferte Caddy besorgt das Zertifikat
  automatisch ([Schnellstart](quickstart.md)).
- Manifest, Service Worker und Icons müssen **ohne Anmeldung** erreichbar sein:
  `/manifest.webmanifest`, `/sw.js`, `/offline.html` und `/icons/*`. Der
  mitgelieferte Caddy liefert sie mit den richtigen Headern aus
  (`Cache-Control: no-cache`, `Service-Worker-Allowed: /`, Medientyp
  `application/manifest+json`).
- Steht vor NENNBOX ein **weiterer Proxy oder ein Zugangsschutz** (z. B. OAuth-Gate,
  Basic-Auth, Cloudflare Access), muss er diese Pfade ausnehmen. Sonst bekommt der
  Browser statt des Manifests eine Anmeldeseite und bietet keine Installation an.
  Der Proxy darf `/sw.js` und `/manifest.webmanifest` nicht dauerhaft cachen.
- Passkeys und E-Mail-Code funktionieren in der installierten App unverändert:
  Adresse und Passkey-Domain bleiben dieselben.

## Installation

- **iPhone/iPad (Safari):** Seite öffnen, unten auf **Teilen** tippen, dann
  **Zum Home-Bildschirm** und **Hinzufügen**. Nur Safari bietet das an.
- **Android (Chrome):** Seite öffnen, im Hinweis auf **Installieren** tippen oder im
  Menü (⋮) **App installieren** bzw. **Zum Startbildschirm hinzufügen** wählen.
- **Desktop (Chrome, Edge):** In der Adressleiste auf das Installieren-Symbol
  klicken oder im Menü **NENNBOX installieren** wählen.

Auf dem Handy zeigt NENNBOX im Verwaltungsbereich einmalig einen kleinen,
ablehnbaren Hinweis. Mit „Nicht jetzt“ erscheint er 90 Tage nicht mehr.

## Updates und Offline

Nach einem Update der Installation zeigt die App „Neue Version verfügbar – Neu
laden“. Erst mit Tippen wechselt sie auf die neue Version; alte Dateien werden
dabei verworfen. Ohne Verbindung erscheint die Seite „Keine Verbindung“. NENNBOX
speichert **keine** Nennungen, Dokumente, Exporte oder Antworten der Schnittstelle
auf dem Gerät ([Datenschutzgrenzen](../architecture/pwa-app-shell.md)).
