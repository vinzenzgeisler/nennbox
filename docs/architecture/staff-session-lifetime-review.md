# Sitzungsdauer pro Verein – defensives Review (#486)

## Schnitt und Vertrag

Die Backend-Grundlage liefert Core, API, additive Migration und Tests (#492).
Der UI-Folgeschnitt ergänzt Vereins-Einstellungen und Gerätewahl. Die Community ist
auf genau einen serverseitig konfigurierten Verein gebunden. Keine Cloud-,
Job-, Berechtigungs- oder Modulverträge werden umgestellt. Der Core importiert
keinen Adapter; die Auth-Komposition reicht die aktuelle Policy hinein.

- Standard: 7 Tage Inaktivität gleitend, 30 Tage absolut ab Ausstellung.
- Inaktivität: 12 Stunden, 1 Tag, 7 Tage oder 30 Tage. Absolut: ganze Tage
  zwischen 1 und 90; kein unbegrenzter Wert. Die kürzere Grenze entscheidet.
- Jeder Identitätsnachweis liest die aktuelle Vereinsregel erneut, auch für
  vorhandene Sitzungen. Nutzung aktualisiert nur `lastSeenAt`, nicht `createdAt`.
- `GET/PATCH /admin/organization/staff-session-policy` ist nur für Vereinsadmins
  verfügbar. JSON: `idleTimeoutMs` und `absoluteTimeoutMs`. Änderungen werden
  im bestehenden Vereinsaudit erfasst und bleiben auf den konfigurierten Verein
  beschränkt. Keine vom Client wählbare Vereins-ID.
- Login-JSON unterstützt `rememberMe` (fehlend = `true`) bei E-Mail-Code,
  Einrichtung, Passwort und Passkey. `false` setzt einen Browser-Sitzungscookie
  und begrenzt serverseitig sowohl Inaktivität als auch absolute Dauer auf
  höchstens 12 Stunden. Die Einschränkung wird vor Cookie-Ausgabe persistiert;
  Rotation übernimmt die Gerätewahl. Browser-Wiederherstellung kann Cookies
  behalten; die serverseitige Grenze ist daher maßgeblich.
- Migration `0098_staff_session_policy` ergänzt eine vereinsbezogene Policy-
  Tabelle mit Defaults und Constraints sowie `staff_session.remember_me`
  (`NOT NULL DEFAULT true`, auch für bestehende Sitzungen). Ohne Policy-Zeile
  gelten dieselben Defaults. Das Journal enthält Index 98.

## Defensives Review

| Prüfung | erfüllt/nicht erfüllt | Datei:Zeile | Fix | Test |
| --- | --- | --- | --- | --- |
| Gleitender Standard und absolute Grenze | erfüllt | `packages/core/src/auth-session-policy.ts:8`, `packages/core/src/auth.ts:55` | Reine, begrenzte Policy; Gleichheit ist abgelaufen | `auth-session-policy.test.ts`: gleitend, absolut, Vereinswert |
| Kein unbegrenzter Wert, maximal 90 Tage | erfüllt | `packages/core/src/auth-session-policy.ts:14`, `packages/adapter-postgres/migrations/0098_staff_session_policy.sql:1` | Validierung plus DB-Constraints | Policy-Unit-Tests und `staff-session-policy.integration.test.ts` |
| Vereinsänderung wirkt auf vorhandene Sitzung | erfüllt | `packages/api/src/staff-auth.ts:78`, `packages/api/src/product-staff-auth.ts:26` | Aktuelle Regel bei jeder Verifikation lesen | DB-Test mit vorhandener Sitzung, kürzerem Vereinswert und anderem Verein |
| Gerätewahl aus: maximal 12 Stunden | erfüllt (Backend) | `packages/api/src/staff-session-cookie.ts:11`, `packages/adapter-postgres/src/staff-sessions.ts:60` | Persistierte Einschränkung vor Ausgabe, Rotation übernimmt sie | Cookie-/Policy-Tests sowie DB-Test für Rotation und Ablauf |
| HttpOnly, Secure, SameSite und Host-Bindung | erfüllt | `packages/api/src/staff-session-cookie.ts:27` | Gemeinsame Cookie-Ausgabe verwendet unveränderte Flags | `staff-session-cookie.test.ts` |
| Admin-Grenze und Origin-Prüfung | erfüllt | `packages/api/src/routes/staff-session-settings.ts:12`, `packages/api/src/app.ts:180` | Bestehende Auth-Middleware vor neuer Route registrieren | `staff-session-settings.test.ts`: 401/403, Wertebereich, Origin-Middleware |
| Widerruf und Rollenänderung bleiben wirksam | erfüllt | `packages/adapter-postgres/src/staff-sessions.ts:91`, `packages/adapter-postgres/src/staff-auth-locks.ts:84` | Konten-/Sitzungssperrreihenfolge und Widerruf unverändert | `staff-membership-invalidation.integration.test.ts` mit maximaler Policy; DB-Test für Widerruf |
| Bestätigungswege verwenden die Vereinsregel bei unveränderter Fünf-Minuten-Frist | erfüllt | `packages/adapter-postgres/src/staff-passkey-registration-session.ts:44`, `packages/api/src/product-staff-auth.ts:43` | Aktuelle Policy an bestehende Proof-Prüfungen durchreichen | `staff-passkey-registration-session.test.ts`: 90 Tage plus unveränderte Proof-Grenze |
| Passwort-/Passkey-Änderung widerruft weiterhin | erfüllt (bestehender Vertrag) | `packages/adapter-postgres/src/staff-passwords.ts:90`, `packages/adapter-postgres/src/staff-passkey-registration.ts:1` | Bestehende transaktionale Widerrufspfade nicht verändert | Bestehende Passwort-/Passkey-Specs im Hook/CI |
| Einstellungen › Sicherheit und Geräte-Checkbox | erfüllt (Implementierung), Bildabnahme offen | `packages/app/src/features/security/SessionLifetimeSettings.tsx:34`, `packages/app/src/features/signin/RememberDevice.tsx:16` | AppSelect/AppTextInput/AppCheckbox aus der Library; GET/PATCH der vorhandenen Vereins-API; Gerätewahl für Code, Einrichtung, Passwort und Passkey | `SessionLifetimeSettings.test.tsx`, `SignIn.test.tsx`, `PasswordSignIn.test.tsx`, Transport-Specs; Lead-Bildabnahme 1440/390 offen |
| Feldhinweis zu geteilten Geräten | erfüllt | `packages/app/src/features/security/SessionLifetimeSettings.tsx:129`, `packages/app/src/features/security/session-lifetime-copy.ts:9` | DE/EN direkt am Auswahlfeld, mit aria-describedby verknüpft; Hinweis auf gleitende Nutzung | `SessionLifetimeSettings.test.tsx`: Text und Feldverknüpfung; `check:i18n` |
| Absolute Obergrenze im Editor | erfüllt | `packages/app/src/features/security/SessionLifetimeSettings.tsx:68` | Ganze Tage 1–90, geladene Werte statt schreibbarer Fallbacks, serverseitige Antwort validiert | `SessionLifetimeSettings.test.tsx`: alle vier Auswahlen, 90 Tage, leer/0/91/Bruchteile |
| Vereinsrechte bleiben serverseitig maßgeblich | erfüllt | `packages/app/src/features/security/SessionLifetimeSettings.tsx:36` | Nur vereinsweite Admin-Präsentation; 403 bei Lesen/Schreiben entfernt Formular, keine neue Rechteprüfung im Backend | `SessionLifetimeSettings.test.tsx`: Viewer, fehlende Rechte, Event-Scope, GET/PATCH 403 |
| Gerätewahl bleibt bei Pfadwechsel und laufendem Autofill aktuell | erfüllt | `packages/app/src/features/signin/usePasskeyAutofill.ts:25`, `packages/app/src/passkeys.ts:98` | Aktuellen Wert erst bei Passkey-Verifikation lesen; Checkbox anfangs an; Passwortwechsel erhält Wert | `EmailCodeSignIn.test.tsx`, `passkeys.test.ts`: laufendes Autofill und an/aus |

## Verifikation und Folgeschnitt

Lokal grün: 37 gezielte Unit-/HTTP-Tests und 23 betroffene DB-Tests über den
vorhandenen Host-Helfer mit lokal gefilterter Spec-Discovery. Der unveränderte
Pre-push-Hook ist einschließlich Format, Lint, Typecheck, Paketgrenzen und
Vitest grün. i18n und Public-Exports sind konsistent, der CSS-Ratchet bleibt
unverändert (Delta 0). CI bleibt der vollständige Integrationsnachweis.

Der UI-Folgeschnitt implementiert diese Auswahl einschließlich absoluter Grenze,
DE/EN-Feldhinweis und Geräte-Checkbox. Nur Bausteine aus `packages/ui`, kein
neues Feature-CSS; CSS-Delta 0. Die lokale UI-/Transport-Verifikation umfasst
91 Tests in acht geänderten Specs; Backend-, Job- und Modulverträge bleiben unverändert.
Ein isoliertes Komponenten-Browser-Spec mit API-Fixtures prüft 1440/390, Speichern,
Überlauf und Gerätewahl beim Pfadwechsel. Es startet keine zusätzlichen Dienste
und ersetzt keine echte eingeloggte Stack-Abnahme. Die vorhandenen Admin-Browser-
Fixtures lieferten 401; daher bleibt diese ebenso wie die Lead-Bildabnahme offen.
Build, i18n, Lint, Typecheck, Format und Public-Exports sind lokal grün.
Die Lead-Bildabnahme bei 1440/390 und die vollständige CI bleiben erforderlich.
Der PR bleibt bis dahin Draft und wird in diesem Schnitt nicht gemergt.
