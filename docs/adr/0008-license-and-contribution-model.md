# ADR 0008: Lizenz und Beitragsmodell

- Status: Accepted (Owner-Entscheidung 2027-01-02, #68)
- Date: 2027-01-02
- Related: ADR 0001 (Editionen), TRADEMARKS.md

Keine Rechtsberatung: Dieses Dokument beschreibt eine Projektentscheidung, keine
rechtliche Bewertung. Für verbindliche Auskünfte ist eine Rechtsberatung nötig.

## Entscheidung

1. Der Quelltext dieses Repositories steht unter der **GNU Affero General Public
   License, Version 3** (SPDX: `AGPL-3.0-only`, ausdrücklich ohne „or later“).
   Der unveränderte offizielle Lizenztext liegt in `LICENSE`.
2. Beiträge werden per **Developer Certificate of Origin (DCO)** angenommen:
   jeder Commit eines Pull Requests trägt ein `Signed-off-by`. Es gibt **kein CLA**;
   Urheberrechte bleiben bei den Beitragenden.
3. Die Marke NENNBOX (Name, Wortmarke, Signet, App-Icon) ist **nicht** Teil der
   Softwarelizenz und wird getrennt in `TRADEMARKS.md` geregelt.
4. Quelltext-Dateien erhalten keine Lizenz-Header. Maßgeblich sind `LICENSE` und das
   Feld `license` in den `package.json`.

## Begründung

- ADR 0001: Community ist kostenlos und selbst hostbar; die Cloud verkauft Betrieb
  und Control-Plane, nicht den Code.
- Die Netzwerkklausel der AGPL (§13) verlangt, dass auch ein als Dienst betriebener,
  geänderter Stand seinen Nutzern im Quelltext angeboten wird. Das schützt vor
  konkurrierenden Hosting-Forks ohne Rückgabe und lässt Selbst-Hosting unverändert zu.
- Die AGPL ist eine von der OSI anerkannte Open-Source-Lizenz. Source-available-Modelle
  (BSL/FSL) entfallen, weil sie es nicht sind.
- DCO ist für kleine, offene Projekte leichtgewichtig; ein CLA würde Beitragende
  zusätzlich binden und wird nicht benötigt.

## Folgen

- Eine spätere Relizenzierung des gesamten Codes (z. B. zusätzliche Lizenz für
  Dritte) ist nur mit Zustimmung aller Beitragenden möglich, deren Code betroffen ist.
  Das gilt für den Owner genauso wie für Externe. Mit DCO gibt es keine
  Rechteübertragung an das Projekt.
- CI prüft `Signed-off-by` für neue Pull-Request-Commits (Bots wie Dependabot
  ausgenommen; bestehende History wird nicht nachgeprüft).
- CI prüft die Lizenzen produktiver Abhängigkeiten gegen eine Allow-Liste
  (`scripts/license-policy.json`); Ausnahmen stehen dort mit Begründung.
- Abhängigkeiten mit nicht kompatiblen Lizenzen (z. B. GPL-2.0-only, SSPL,
  Commons Clause) werden nicht aufgenommen.
- Die Marke bleibt vorbehalten; AGPL-Forks dürfen den Code nutzen, nicht
  automatisch den Namen und das Logo.
