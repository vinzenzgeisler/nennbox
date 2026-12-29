# Defensiver Review: Admin-Deep-Links (#424/#423)

## Ergebnis

| Anforderung | Ergebnis | Beleg | Prüfung |
| --- | --- | --- | --- |
| Link erteilt keine Rechte | Erfüllt | AuthenticatedAdmin.tsx:24–48 stellt die Sitzung vor AdminApplication her; unverändert packages/api/src/routes/entry-admin-actions.ts:13–18: requireMember(entry:read), kontextgebundener Read | Realer abgemeldeter Deep-Link-Smoke; API-Tests bleiben unverändert |
| returnTo nur gleiche Origin und /app/* | Erfüllt | packages/app/src/adminReturnTo.ts:8–28: Origin, Credentials, Pfad, Steuerzeichen und Backslashes werden geprüft | adminRoute.test.ts: defensive returnTo validation, fremde Origin, URL-Credentials, Traversal, kodierte Slash/Backslash, ungültige Kodierung |
| Einmaliger Rücksprung ohne OIDC-Änderung | Erfüllt | adminReturnTo.ts:30–48; auth.ts:95 ff.; AuthenticatedAdmin.tsx:33 ff. | Realer E-Mail-Code-Login direkt auf dem Deep Link; OIDC-Adapter und /auth/callback nicht geändert |
| Fremde Veranstaltung/ID offenbart keine Details | Erfüllt | useAdminRouting.ts:42–47, 72–75, 96–113: nur Events aus autorisiertem Read, Statusbehandlung und eventId-Abgleich | useAdminRouting.test.tsx: 403, 404, unbekannter Event, Event-ID-Mismatch, Wechsel nur zu bekanntem Event |
| Keine Teilnehmerdaten oder Tokens im Teilen-Link | Erfüllt | EntryShareButton.tsx: URL aus eventSlug und entryId, ohne Query/Hash; useAdminRouting.ts: Detailöffnung entfernt Listenquery | adminRoute.test.ts und admin-routing.spec.ts: Clipboard-URL entspricht reinem Detailpfad; nativer Share-Aufruf |
| Ruhige Fehlerseite | Erfüllt | AdminRouteStatus.tsx nutzt ErrorPage aus packages/ui, keine Serverdiagnostik | Hook-Statusfälle und unbekannte ID im Browser |
| Keine neue Referrer-/Auth-Policy | Erfüllt | Kein Diff an Server-Headern, Auth-Guards oder auth-oidc.ts | Diff-Review und bestehende API-/CI-Tests |

Die Dateinamen ohne vollständigen Pfad liegen unter
packages/app/src/features/shell; EntryShareButton unter
packages/app/src/features/entries/detail. Die Funktions- und Testnamen sind bei
Zeilenverschiebungen die verbindlichen Anker.

## UI-/Design-Review

Die originale N3Nennung.dc.html wurde bei 1440 px gerendert und als Bild mit der
realen Ansicht verglichen. Desktop/Handy wurden mit echten Demo-Nennungen bedient.
Neue, beabsichtigte Unterschiede: Kopf-Aktion „Link teilen“, Bibliotheks-Toast für
Kopierbestätigung und semantische, klickbare Breadcrumb-Vorfahren. Keine neuen
Feature-Styles, kein CSS-Ratchet-Zuwachs und keine funktionslosen neuen Controls.

Bestehende Unterschiede zur alten N3-Quelle bleiben bewusst unberührt: aktuelles
Produkt zeigt Warnungskarten, die heutige Unterlagen-/Nachrichten-Reiterstruktur,
Seitenschienenaktionen statt der alten Statusknöpfe, Produktionsdaten und den
bereits etablierten mobilen Detailkopf samt unterer Aktionsleiste. Die mobile
Detailansicht ersetzt die Hauptnavigation weiterhin durch diese Aktionsleiste;
ihr vorhandener Zurück-Kopf führt zur Liste. Kein Eingriff in #414/#417.

Explizite Grenzen: exakte Listen-Scrollposition wird nicht zusätzlich gespeichert;
Filter/Suche werden über Listen-URL und History erhalten. Die UI-Mitgliedschaft
wird aus den bestehenden autorisierten /admin/events-Resultaten abgeleitet;
serverseitige Rollen und Mandantengrenzen sind unverändert maßgeblich.
