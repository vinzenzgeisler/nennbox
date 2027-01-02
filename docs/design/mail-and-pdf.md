# Gestaltungsvorgabe: Mails und PDFs

Status: Entwurf zur Owner-Abnahme (#509 Schritt B). Muster: `docs/design/mail-and-pdf-samples/` (Erzeugung: `npx tsx …/build-mails.ts`, `build-pdfs.ts`, `build-logo.ts`, `build-sheets.ts`). Maßstab: Stripe/Linear-Transaktionsmails, ein Stripe-artiger Beleg.

## 1. Grundsätze
- Ein Anliegen pro Mail, eine Hauptaktion (Knopf). Kein Knopf, wenn die Mail selbst die Aktion ist (Anmelde-Code).
- Alltagssprache, Du-Form, kurze Sätze. Aufbau: Überschrift → ein Satz Anlass → Fakten (nur was die Mail braucht) → Hauptaktion → „Wie geht es weiter?“ (2–3 Schritte) → Hinweis.
- Keine IDs, Rohwerte, Enum-Namen (`event_admin`), keine UTC-Zeiten. Betreff ≠ Überschrift; Veranstaltungsname höchstens einmal im Betreff und einmal in den Fakten.

## 2. Tokens (aus `packages/ui/src/app-tokens.css`)
Text `--nb-fg` #18201C, gedämpft `--nb-fg-muted` #6E7570 (4,8 : 1), Trenner `--nb-border` #EAEBE8, Seite `--nb-bg-subtle` #F7F7F5, Karte `--nb-bg` #FFF. Schrift `--nb-font` (Inter → Helvetica Neue → Arial), Code `--nb-font-mono`. Marke `--nb-brand` #193B30 ist nur der neutrale Standard-Akzent. Mails dürfen keine CSS-Variablen nutzen, die Werte werden beim Rendern eingesetzt.

## 3. Mail
- **Raster:** 600 px, Außenrand 16 px, Karte 32 px Innenabstand, Radius 12 px, 1 px Rand statt Schatten. Eine Spalte, Mobil ohne Anpassung lesbar.
- **Kopf:** Logo 40 × 40 px (Radius 10) + Vereinsname 15 px/600, links. Ohne Logo: Monogramm-Kachel in Akzentfläche. Kein Banner.
- **Typografie (zwei Ebenen):** Überschrift 24 px/600, Text 16 px (Fakten und Schritte 15 px). Hervorhebung nur durch 600. Code 32 px mono.
- **Fakten:** Zeilenliste mit Trennlinien, Label links gedämpft, Wert rechts 600; transparent, nie eigene helle Fläche.
- **Knopf:** 15 px/600, Radius 8, Höhe ≈ 46 px, Fläche = Akzentfläche. Sekundär (Ablehnung, Hinweise): nur Rahmen.
- **Fuß:** Vereinsname, Anschrift, Impressum, Datenschutz (13 px gedämpft), zuletzt „Versendet über NENNBOX“.
- **Preheader:** immer gesetzt, 40–90 Zeichen, ergänzt den Betreff (nennt Folge oder Frist, wiederholt ihn nicht), per verstecktem `div` plus Füllzeichen.
- **Dunkelmodus:** `color-scheme: light dark` und `prefers-color-scheme`. Seite #0C100E, Karte #111714, Rand #232A26, Text #EEF0ED, gedämpft #9AA39D. Alle Flächen wechseln (Fakten nie hell bleiben). Knopf im Dunkeln: Fläche = aufgehellter Akzent mit dunkler Schrift; Rahmenknopf und Links in aufgehelltem Akzent (≥ 4,5 : 1). Logo liegt auf heller Kachel, damit jedes Logo lesbar bleibt.
- **Klartext-Teil:** gleiche Reihenfolge und Texte, ohne Tabellenreste.

## 4. PDF
- **Raster:** A4, Rand 20 mm, Inhaltsbreite 170 mm, Zeilenhöhe 6 mm, Tabellenzeile 8 mm, Trennlinien 0,5 pt #DCDEDA. Spalten: Label 55 mm / Wert 115 mm; Beträge rechtsbündig.
- **Kopf (jede Seite):** Logo 10 × 10 mm, Vereinsname 10 pt fett, Anschrift 8 pt gedämpft; rechts Dokumentart; darunter 1,5 pt Linie in Akzentfläche.
- **Fuß (jede Seite):** Linie, Vereinsname · Anschrift · Kontakt (8 pt), rechts „Seite x von y“.
- **Typografie (zwei Ebenen):** Titel und Kennzahl 20 pt fett, Text 10 pt (regular/fett). Fußzeile 8 pt gilt als Kleingedrucktes, kein Fließtext. Schrift vorerst DejaVu (im Repo); Inter wäre ein separater Schritt.
- **Aufbau:** Titel + eine Unterzeile (Veranstaltung · Datum), Kernwert, Faktenzeilen, „Wie geht es weiter?“. Tabellen wiederholen den Kopf nach Seitenumbruch (Kassenabschluss). Druck in S/W muss lesbar bleiben: Akzent nur für die Linie, nie für Information.

## 5. Formate
- Datum `12. Juni 2027` (de-DE lang), in Tabellen `12.06.2027`. Zeit `07:00 Uhr` in der Zeitzone der Veranstaltung, nie UTC.
- Beträge `95,00 €` (de-DE, geschütztes Leerzeichen), Menge ohne Einheit-Rohwerte. Klasse und Startnummer wie erfasst.
- Belegnummer ist als einzige Kennung erlaubt (`B-2027-0169`); interne IDs und Sitzungs-IDs nie. Rollen und Status als Klartext.
- Andere Sprachen (CS/PL) nutzen dieselben Muster, nur Formate der Sprache; Textlängen +30 % einplanen.

## 6. Branding light (#510)
- Eingang: Logo (PNG, transparent, quadratisch oder ≤ 3 : 1 — im Muster quadratisch), Akzentfarbe, Vereinsname, Anschrift aus den Vereinsdaten. Keine freien Kopf-/Fußzeilen, keine eigenen Schriften.
- Fallback ohne Logo: Monogramm-Kachel (Mail) bzw. nur Text (PDF). Fallback ohne Akzent: `--nb-brand` #193B30.
- Akzent wird nie ungeprüft eingesetzt: `deriveAccessibleBrandColors` (packages/contracts) liefert Fläche und Schriftfarbe mit ≥ 4,5 : 1; Hellmodus-Links werden abgedunkelt, Dunkelmodus-Links aufgehellt. Beispiel Orange #F26B1D: weiße Schrift hätte 3,0 : 1, daher dunkle Schrift auf dem Knopf.
- Akzent trägt nur Knopf, Link und Linie im PDF-Kopf; Status (ok/Fehler) behält eigene Rückmeldefarben.

## 7. Barrierefreiheit
- Kontrast Text ≥ 4,5 : 1, Knopf ≥ 4,5 : 1 (Fläche/Schrift), Rahmen ≥ 3 : 1; Bedeutung nie nur durch Farbe.
- Logo `alt=""` (Vereinsname steht daneben); echte `<h1>`/`<h2>`/`<ol>`; Tabellen für Fakten mit `role="presentation"`; Linktext beschreibt das Ziel; Tippfläche Knopf ≥ 44 px.
- PDF: Titel-Metadaten und Sprache setzen, Text echt (nicht als Bild), Mindestschrift 8 pt.
