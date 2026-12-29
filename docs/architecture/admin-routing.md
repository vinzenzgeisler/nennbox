# Admin-Links und Browsernavigation

Die Admin-App verwendet die native History API mit einem zentralen Parser/Builder
(`packages/app/src/features/shell/adminRoute.ts`). Es war keine Router-Bibliothek
installiert. Gegenüber einer neuen Bibliothek ist die kleine Anbindung für die
flache Shell kleiner: bestehende Zustände und SPA-Fallback bleiben erhalten,
keine zweite Routing-Hierarchie und keine zusätzliche Laufzeitabhängigkeit.

## Ziele

- /app/events/<slug>/entries und /entries/<entryId>; Detail-Reiter mit ?tab=documents,
  messages oder history.
- /payments, /messages, /tickets, /documents, /overview.
- /settings und /settings/<seite> (z. B. team, setup, workflow, memory).

Listenfilter bleiben auf der Listen-URL. Beim Öffnen eines Details werden Suchtexte
nicht in die Detail-URL übernommen. Der Teilen-Button erzeugt ausschließlich den
kanonischen Veranstaltungspfad mit der Nennungs-ID, ohne Query, Namen, E-Mail,
Zugriffstoken oder Dokumentlinks. Er nutzt Web Share, sonst Clipboard mit Bestätigung.

## Navigation und Brotkrümel

Ein erneuter Klick auf einen Hauptmenüpunkt öffnet immer die Bereichswurzel,
auch auf dem Handy. Der Nennungsbereich übernimmt nach Möglichkeit die letzte
Listen-URL mit ihren Filtern. Einstellungen führen zurück zur Übersicht.
Desktop-Brotkrümel sind ein nav-Landmark mit geordneter Liste: Veranstaltung
bleibt die Wechsel-Auswahl, Vorfahren sind echte Links und das letzte Segment
trägt aria-current=page. Modifizierte Klicks öffnen Links browserüblich separat.
Handys behalten die vorhandenen kompakten Zurück-Köpfe; die Hauptnavigation
verwendet denselben Wurzelwechsel. „Alle Einstellungen“ heißt „Einstellungen“.
Der neue Breadcrumbs-Baustein gehört zur UI-Bibliothek (bewusste öffentliche
API-Erweiterung); Feature-CSS und CSS-Ratchet bleiben unverändert.

## Defensive Grenzen

Ein Link ist keine Berechtigung. AuthenticatedAdmin stellt zuerst die Sitzung
wieder her. Die Veranstaltung muss aus /admin/events stammen; anschließend wird
die Nennung über den unveränderten autorisierten /admin/entries/:id-Endpunkt
aufgelöst. Ihre eventId muss zur URL-Veranstaltung passen. Fremde/unbekannte
Veranstaltungen und IDs werden ruhig als 404, serverseitig verweigerte Reads als
403 angezeigt. Vorhandene Mitgliedschaften erlauben automatischen Veranstaltungswechsel.

OIDC-Callback und OIDC-State bleiben unverändert. Vor der Anmeldung wird in
sessionStorage ein Rücksprung gespeichert, nach erfolgreicher Wiederherstellung
am /app-Landeplatz einmalig konsumiert. Nur gleiche Origin, ohne Credentials,
nur /app/*; Backslashes, Steuerzeichen und ausbrechende Pfade werden verworfen.
Die E-Mail-Code-Anmeldung findet direkt an der Deep-Link-Adresse statt.

Die bestehende Referrer-Policy und alle serverseitigen Zugriffskontrollen bleiben
unverändert. Routentests prüfen Parser/Builder und Open-Redirect-Fälle;
admin-routing.spec.ts prüft den realen Browser inklusive Login, Reload und History.
