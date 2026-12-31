---
title: Speicher
description: Uploads lokal oder in S3-kompatiblem Speicher ablegen.
sidebar:
  order: 4
---

Uploads und Dokumente liegen im Dateispeicher. Den Speicher wählst du mit `STORAGE_PROVIDER`. **API und Worker müssen denselben Wert verwenden.**

| Wert | Bedeutung |
| --- | --- |
| `disabled` | Standard: kein Dateispeicher. |
| `local` | Dateien liegen in einem Verzeichnis (`STORAGE_LOCAL_ROOT`). |
| `s3` | S3-kompatibler Speicher (`STORAGE_S3_BUCKET`). |

## Lokal

Im Docker-Stack liegen lokale Uploads standardmäßig unter `/data/uploads`. Nimm das Verzeichnis ins Backup auf (siehe [Backup und Restore](/selbst-betreiben/backup-und-restore/)): `data.tar.gz` enthält `/data`, also Uploads und Geheimnisse.

## S3 und kompatible Dienste

| Variable | Bedeutung |
| --- | --- |
| `STORAGE_S3_BUCKET` | Pflicht bei `s3`. |
| `STORAGE_S3_REGION`, `STORAGE_S3_ENDPOINT` | Optional. Mit Endpunkt nutzt NENNBOX Path-Style (für MinIO u. ä.). |
| `STORAGE_S3_ACCESS_KEY_ID`, `STORAGE_S3_SECRET_ACCESS_KEY` | Nur zusammen. Ohne beide gilt die Standard-Anmeldekette der Umgebung. |

:::caution
Bei `s3` oder einem Speicher außerhalb von `/data` ist der Dateibestand **nicht** im NENNBOX-Backup. Sichere ihn separat.
:::

## Aufbewahrung

Uploads unbestätigter Nennungen bleiben standardmäßig 7 Tage liegen (`REGISTRATION_UPLOAD_RETENTION_DAYS`, 1–365, nur Worker). Löschfristen für Teilnehmerdaten beschreibt [Abschluss & Archiv](/anleitungen/abschluss-und-archiv/); Unterlagen werden mit den Teilnehmerdaten entfernt. Der Worker und der Speicher müssen dafür dauerhaft laufen, denn bei Speicherfehlern wird die Dateilöschung wiederholt.
