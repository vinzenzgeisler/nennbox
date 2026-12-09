import { refundConflictText } from './refundConflictText.js';

/** Maps a failed response to the message the entry detail shows. */
export const entryFailureMessage = (
  status: number,
  action: string,
  code?: string,
  reason?: string,
) =>
  (status === 409 ? refundConflictText(code, reason) : undefined) ??
  (status === 401
    ? 'Deine Anmeldung ist abgelaufen. Bitte melde dich erneut an.'
    : status === 403
      ? `Du darfst ${action} nicht.`
      : status === 404
        ? 'Die Nennung wurde nicht gefunden.'
        : status === 503 && code === 'Refund unavailable'
          ? 'Die Erstattung konnte nicht abgeschlossen werden. Versuche es mit derselben Eingabe erneut; eine schon ausgelöste Erstattung wird dabei nicht doppelt ausgeführt.'
          : status === 503 && code === 'Unavailable'
            ? 'Die Online-Zahlung ist auf diesem Server nicht eingerichtet.'
            : status === 409 && code === 'Refund could not be recorded'
              ? 'Die Erstattung wurde bei Stripe ausgelöst, aber nicht im Zahlungsprotokoll verbucht. Bitte versuche es erneut.'
              : status === 409
                ? code === 'Passenger exists'
                  ? 'Für diese Nennung ist bereits ein Beifahrer eingetragen. Bitte lade die Detailansicht neu.'
                  : code === 'Passenger completed'
                    ? 'Der Beifahrer hat seine Daten bereits abgeschlossen.'
                    : code === 'stale'
                      ? 'Die Nennung wurde inzwischen geändert. Bitte lade die Detailansicht neu.'
                      : code === 'document_not_uploaded'
                        ? 'Dieses Dokument wurde inzwischen entschieden. Bitte lade die Detailansicht neu.'
                        : code === 'capacity'
                          ? 'Die Zielklasse ist inzwischen voll.'
                          : code === 'class'
                            ? 'Die Zielklasse ist geschlossen oder gehört nicht zu dieser Veranstaltung.'
                            : 'Name, Geburtsdatum und Land gehören zur Person und gelten auch für ihre Nennungen in anderen Veranstaltungen. Sie lassen sich hier nicht ändern.'
                : status === 422
                  ? code === 'no_passenger'
                    ? 'Bitte gib Vor- und Nachname des Beifahrers an.'
                    : code === 'unavailable' || code === 'Passenger unavailable'
                      ? 'Für diese Nennung ist kein Beifahrer vorgesehen.'
                      : code === 'reason'
                        ? 'Bitte gib eine Begründung ein.'
                        : code === 'amount'
                          ? 'Bitte gib einen gültigen Betrag ein.'
                          : code === 'note'
                            ? 'Bitte gib einen Notiztext ein.'
                            : 'Die Eingaben wurden vom Server abgelehnt. Bitte prüfe sie.'
                  : status === 400
                    ? 'Die Eingaben wurden vom Server abgelehnt. Bitte prüfe sie.'
                    : 'Der Server konnte die Anfrage nicht ausführen.');
