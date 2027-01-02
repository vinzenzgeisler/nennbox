# Ablaufvarianten – Qualitätsgate #498

Stand: Implementierung; Ergebnisse folgen nach dem Postgres-Lauf.

## Matrix

Vollständiges kartesisches Produkt aus Warteliste ja/nein, Ablehnung ja/nein,
Vorauswahl ja/nein, eigenem zusätzlichem Zulassungsstatus gleicher Bedeutung
ja/nein, Online/Überweisung/bar, Zahlung vor/nach Zulassung und Haftverzicht
on_site/advance/off: **288 Varianten**. Bar-Varianten erlauben ausschließlich
Vor-Ort-Zahlung. Vorauswahl ist ein zusätzlicher offener Arbeitsschritt, kein
separater Produkt-Schalter. Zahlungsreihenfolge beschreibt ausgeführte Schritte,
keine konfigurierbare Zahlungssperre. Externe Zahlungsanbieter werden nicht
kontaktiert; echte Adapter-Ereignisse buchen gegen PostgreSQL.

## Invarianten und Ergebnis

In Arbeit: Plätze/Startnummern, Nachrücken, Rechnungsbezug, Buchungswiederholung,
Soll/Ist/Erstattung, gültige Wege und bestätigte Migrationen.

## Gefundene Lücken

- G1: Optionale Wartelisten-/Ablehnungskategorien wurden vom Validator verlangt.
  Kleine Korrektur mit neuen Regressionstests in diesem PR.
- G2: Der Validator unterscheidet keine bewusst terminalen von versehentlich
  endenden Status. Ein expliziter Soll-Test bleibt erwartbar fehlschlagend;
  das Gesamtgate ist damit noch nicht vollständig erfüllt.

Reine Test-/interne Validator-Korrektur; finale Verhaltensdokumentation folgt.
