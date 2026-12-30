export const checkoutCopy = {
  de: {
    loading: 'Zahlung wird geöffnet …',
    notStarted: 'Zahlung nicht gestartet',
    retry: 'Erneut versuchen',
    pending:
      'Für diese Nennung läuft bereits eine Zahlung, oder sie wurde schon bezahlt. Der Zahlungsstand wird aktualisiert, sobald die Zahlung bestätigt ist.',
    label: 'Online bezahlen',
    pay: 'Jetzt bezahlen',
    processing: 'Zahlung wird verarbeitet …',
    failed:
      'Die Zahlung konnte nicht bestätigt werden. Bitte prüfe deine Zahlungsdaten und versuche es erneut.',
    next: 'Nach der Zahlung kehrst du zu NENNBOX zurück. Die Bestätigung erscheint, sobald die Zahlung verbucht ist.',
    contact: 'Kontakt',
    amount: 'Jetzt fällig',
    event: 'Veranstaltung',
    due: 'Fällig bis',
    secure: 'Deine Zahlungsdaten werden sicher direkt von Stripe verarbeitet.',
  },
  en: {
    loading: 'Opening payment …',
    notStarted: 'Payment not started',
    retry: 'Try again',
    pending:
      'A payment for this entry is already running, or it has been paid. The status updates as soon as the payment is confirmed.',
    label: 'Pay online',
    pay: 'Pay now',
    processing: 'Processing payment …',
    failed:
      'Payment could not be confirmed. Please check your payment details and try again.',
    next: 'After payment you return to NENNBOX. Confirmation appears once the payment is recorded.',
    contact: 'Contact',
    amount: 'Due now',
    event: 'Event',
    due: 'Due by',
    secure: 'Your payment details are securely processed directly by Stripe.',
  },
} as const;
