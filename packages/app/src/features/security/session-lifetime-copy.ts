export const sessionLifetimeCopy = {
  de: {
    metadata: { status: 'source' },
    messages: {
      title: 'Angemeldet bleiben',
      description:
        'Gilt für neue und bestehende Verwaltungssitzungen dieses Vereins.',
      idle: 'Angemeldet bleiben',
      hint: 'Kürzer ist sicherer auf geteilten Geräten; die Dauer verlängert sich bei jeder Nutzung.',
      hours12: '12 Stunden',
      day1: '1 Tag',
      days7: '7 Tage (Standard)',
      days30: '30 Tage',
      absolute: 'Absolute Obergrenze in Tagen',
      absoluteHint:
        '1 bis 90 Tage, Standard 30 Tage. Danach ist eine neue Anmeldung nötig, auch bei regelmäßiger Nutzung. Die kürzere Grenze gilt.',
      save: 'Änderungen speichern',
      saving: 'Wird gespeichert …',
      saved: 'Sitzungsdauer gespeichert.',
      loading: 'Sitzungsdauer wird geladen …',
      loadError: 'Die Sitzungsdauer konnte nicht geladen werden.',
      saveError:
        'Die Änderung konnte nicht gespeichert werden. Deine Eingaben bleiben erhalten.',
      retry: 'Erneut versuchen',
      denied:
        'Nur Administratoren mit Vereinsrechten dürfen die Sitzungsdauer ändern.',
      remember: 'Auf diesem Gerät angemeldet bleiben',
    },
  },
  en: {
    metadata: { status: 'translated' },
    messages: {
      title: 'Stay signed in',
      description: 'Applies to new and existing staff sessions for this club.',
      idle: 'Stay signed in',
      hint: 'Shorter is safer on shared devices; the duration resets with every use.',
      hours12: '12 hours',
      day1: '1 day',
      days7: '7 days (default)',
      days30: '30 days',
      absolute: 'Absolute limit in days',
      absoluteHint:
        '1 to 90 days, default 30 days. A new sign-in is required afterwards, even with regular use. The shorter limit applies.',
      save: 'Save changes',
      saving: 'Saving …',
      saved: 'Session duration saved.',
      loading: 'Loading session duration …',
      loadError: 'The session duration could not be loaded.',
      saveError: 'The change could not be saved. Your input has been kept.',
      retry: 'Try again',
      denied:
        'Only administrators with club-wide access may change the session duration.',
      remember: 'Stay signed in on this device',
    },
  },
} as const;
