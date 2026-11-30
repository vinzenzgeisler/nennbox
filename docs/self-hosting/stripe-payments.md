# Online-Zahlung mit Stripe einrichten (Selbstbetrieb)

NENNBOX Community nimmt Startgeld online über **Stripe Checkout** an. Das Geld
geht auf das Stripe-Konto deines Vereins; NENNBOX speichert keine Kartendaten und
keine Schlüssel in der Datenbank. Die Zahlung öffnet sich eingebettet in der
NENNBOX-Seite (Nennformular und Fahrerportal), nicht auf einer fremden Seite.
Überweisung und „Später bezahlen“ funktionieren unabhängig davon weiter.

Technischer Hintergrund: [docs/architecture/payments.md](../architecture/payments.md).

## 1. Schlüssel

Im Stripe-Dashboard unter **Entwickler → API-Schlüssel** brauchst du drei Werte:

| Variable | Wert | Zweck |
| --- | --- | --- |
| `STRIPE_SECRET_KEY` | `sk_test_…` oder `sk_live_…` | Server: Zahlung anlegen, erstatten |
| `STRIPE_PUBLISHABLE_KEY` | `pk_test_…` oder `pk_live_…` | Browser: Zahlungsfenster laden (öffentlich) |
| `STRIPE_WEBHOOK_SECRET` | `whsec_…` | Server: Stripe-Ereignisse prüfen |

Alle drei gehören zusammen; sind nur einige gesetzt, startet der Dienst mit einer
Fehlermeldung statt die Online-Zahlung still abzuschalten. Setze sie in der
Umgebung von **API und Worker** oder als Datei (Docker/Systemd-Secrets):

```bash
STRIPE_SECRET_KEY_FILE=/run/secrets/stripe_secret_key
STRIPE_PUBLISHABLE_KEY_FILE=/run/secrets/stripe_publishable_key
STRIPE_WEBHOOK_SECRET_FILE=/run/secrets/stripe_webhook_secret
```

Je Wert gilt entweder die Variable **oder** die `_FILE`-Variante, nicht beide. Eine
leere Datei ist ein Fehler. Außerdem muss `CANONICAL_BASE_URL` (die öffentliche
Adresse deiner Installation, `https://…`) gesetzt sein: Dorthin kehrt der Teilnehmer
nach der Zahlung zurück. Prüfe nach dem Start in der Admin-App unter
**Einrichten → Zahlung**: Ist Online-Zahlung eingeschaltet, aber der Server hat
keine Schlüssel, steht dort eine Warnung; im Testmodus steht dort ein Hinweis.

## 2. Webhook-Endpunkt

Stripe meldet bezahlte Zahlungen an NENNBOX; ohne Webhook wird nichts verbucht.

Dashboard → **Entwickler → Webhooks → Endpunkt hinzufügen**:

- **URL:** `https://<deine-domain>/webhooks/stripe` (muss aus dem Internet
  erreichbar sein und über HTTPS laufen).
- **API-Version:** `2026-08-26.dahlia` (die Version, gegen die NENNBOX getestet ist
  und die jede Anfrage verwendet).
- **Ereignisse:**

| Ereignis | Wirkung in NENNBOX |
| --- | --- |
| `checkout.session.completed` | Zahlung eingegangen: im Zahlungsprotokoll verbucht, Bestätigungsmail |
| `checkout.session.async_payment_succeeded` | Zahlungsart mit verzögerter Bestätigung wurde bestätigt: verbucht |
| `checkout.session.async_payment_failed` | Verzögerte Zahlung ist gescheitert: Zahlung bleibt offen |
| `checkout.session.expired` | Zahlungsfrist abgelaufen: Zahlung bleibt offen, ein neuer Versuch ist möglich |
| `charge.refunded` (optional) | wird quittiert, aber nicht verbucht (NENNBOX bucht Erstattungen selbst) |

Kopiere danach das **Signiergeheimnis** (`whsec_…`) des Endpunkts in
`STRIPE_WEBHOOK_SECRET`. Andere Ereignisse sind nicht nötig; sie werden quittiert
und ignoriert. Eine Erstattung, die du direkt im Stripe-Dashboard auslöst, taucht
im Zahlungsprotokoll von NENNBOX **nicht** auf; erstatte über NENNBOX
(Nennung → Unterlagen und Zahlung → „Erstattung auslösen“).

## 3. Zahlungsarten

In der Admin-App unter **Einrichten → Veranstalter und Zahlung** schaltest du
„Online bezahlen anbieten (Stripe)“ ein und wählst:

- **Stripe entscheidet (empfohlen).** Der Checkout zeigt die Zahlungsarten, die
  du im Stripe-Dashboard unter **Einstellungen → Zahlungsmethoden** aktiviert hast,
  passend zu Land, Betrag und Gerät (zum Beispiel Karte, Apple Pay, Google Pay,
  PayPal, Klarna). Änderungen im Dashboard gelten sofort. Neue Stripe-Konten
  haben oft mehrere Zahlungsarten schon aktiv: prüfe die Liste einmal.
- **Nur bestimmte Zahlungsarten.** Du begrenzt den Checkout auf Karte, PayPal
  und/oder Klarna. Eine Art erscheint trotzdem nur, wenn sie im Dashboard
  aktiviert ist.

**SEPA-Lastschrift** bietet NENNBOX nicht als Auswahl an. Wenn du sie im Dashboard
aktivierst und Stripe entscheiden lässt, kann sie im Checkout erscheinen; das
Geld trifft dann erst nach einigen Tagen ein (verzögerte Bestätigung). Deaktiviere
sie im Dashboard, wenn du das nicht möchtest. Die Zahlungsfrist eines geöffneten
Zahlungsvorgangs (Standard 60 Minuten, 30 bis 1440) stellst du im selben
Abschnitt ein.

Das Aussehen des Zahlungsfensters (Logo, Farben) legst du im Stripe-Dashboard unter
**Einstellungen → Branding** fest; NENNBOX bettet es unverändert ein.

## 4. Testmodus

1. Mit `sk_test_…`, `pk_test_…` und dem Signiergeheimnis eines **Testmodus**-Endpunkts
   starten. Die Admin-App zeigt „Stripe läuft im Testmodus“.
2. Testkarten (beliebige Zukunftsdaten, beliebiger CVC):

   | Karte | Ergebnis |
   | --- | --- |
   | `4242 4242 4242 4242` | Zahlung gelingt |
   | `4000 0025 0000 3155` | verlangt 3-D Secure (im Testfenster „Complete“ wählen) |
   | `4000 0000 0000 0002` | wird abgelehnt |

3. Lokal ohne öffentlichen Webhook-Endpunkt leitet die Stripe CLI die Ereignisse an
   deine Installation weiter:

   ```bash
   stripe listen --forward-to http://127.0.0.1:3000/webhooks/stripe
   ```

   Die CLI zeigt ein Signiergeheimnis (`whsec_…`); setze es als
   `STRIPE_WEBHOOK_SECRET` (`stripe listen --print-secret` gibt es allein aus).

Für Entwickler: `scripts/stripe-sandbox-test.sh` prüft den ganzen Ablauf gegen ein
Stripe-Testkonto (siehe Architektur-Doku, Abschnitt „Tests“).

## 5. Reverse-Proxy und Content-Security-Policy

Das Zahlungsfenster lädt `https://js.stripe.com`. Setzt du vor der App eine
Content-Security-Policy, erlaube mindestens (nach Stripes Dokumentation):

```
script-src  https://js.stripe.com
frame-src   https://js.stripe.com https://hooks.stripe.com https://checkout.stripe.com
connect-src https://api.stripe.com https://checkout.stripe.com https://merchant-ui-api.stripe.com
img-src     https://*.stripe.com
```

Im Livemodus verlangt Stripe.js HTTPS; im Testmodus genügt für `localhost` HTTP.
Die API selbst sendet nur JSON mit strenger Policy und braucht keine Ausnahme.

## 6. Fehlersuche

| Beobachtung | Ursache |
| --- | --- |
| Online-Option fehlt im Formular | Online-Zahlung für die Veranstaltung aus, oder Server ohne Schlüssel/`CANONICAL_BASE_URL` (Warnung in den Einstellungen) |
| Dienst startet nicht, „Invalid configuration variables: STRIPE_…“ | Nur ein Teil der drei Werte, Wert doppelt (Variable und Datei), leere Datei oder falscher Schlüsseltyp |
| Zahlung gelungen, Nennung bleibt „offen“ | Webhook kommt nicht an: URL, HTTPS, Signiergeheimnis, Ereignisliste, Stripe-Dashboard → Webhooks → Zustellungen |
| Zahlungsfenster bleibt leer | Content-Security-Policy blockiert `js.stripe.com`, oder der Publishable Key passt nicht zum Secret Key (Testmodus gegen Livemodus) |
| Zahlungsart fehlt im Checkout | Im Stripe-Dashboard nicht aktiviert, für Land/Betrag nicht verfügbar oder in NENNBOX eingeschränkt |
