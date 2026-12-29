export const clubMemoryCopy = {
  de: {
    metadata: { status: 'source' },
    messages: {
      title: 'Teilnehmer-Gedächtnis',
      description:
        'Eigene Angaben bei späteren Nennungen wiederverwenden – freiwillig und nur innerhalb dieses Vereins.',
      heading: 'Wiederkehrende Teilnehmer',
      enabled: 'Teilnehmer-Gedächtnis anbieten',
      on: 'An',
      off: 'Aus · Standard',
      scope:
        'Mit eigener Einwilligung werden eigene Fahrer- und Fahrzeugangaben sowie gültige Unterlagen für spätere Nennungen gespeichert. Keine Gesundheitsdaten und keine Angaben Dritter. Andere Vereine haben keinen Zugriff.',
      inactive:
        'Ausgeschaltet wird kein Gedächtnis-Angebot im Teilnehmerbereich oder Nennformular gezeigt. Die normale Nennung und der Teilnehmerzugang bleiben unverändert.',
      retention: 'Aufbewahrung nach letzter Nutzung',
      months: '{months} Monate',
      standard: 'Standard ({months} Monate)',
      custom: 'Bisherige Frist (ca. {months} Monate)',
      bounds:
        '12–36 Monate, Standard 24 Monate. Engere Installationsgrenzen werden berücksichtigt. Nach Ablauf ohne Nutzung wird das Gedächtnis gelöscht.',
      future:
        'Eine geänderte Frist gilt nur für künftige Einwilligungen. Bestehende Einwilligungen und ihre Löschfristen bleiben unverändert; bereits gelöschte Angaben werden nicht wiederhergestellt.',
      privacy: 'Freiwillig und vereinsintern',
      consent:
        'Das Einschalten ersetzt keine persönliche Einwilligung. Teilnehmende entscheiden selbst über Übernahme, Widerruf und Löschen. Bestehende Nennungen werden dadurch nicht geändert.',
      save: 'Änderungen speichern',
      saving: 'Wird gespeichert …',
      saved: 'Gedächtnis-Einstellungen gespeichert.',
      loading: 'Gedächtnis-Einstellungen werden geladen …',
      loadError: 'Die Gedächtnis-Einstellungen konnten nicht geladen werden.',
      saveError:
        'Die Änderung konnte nicht gespeichert werden. Deine Eingaben bleiben erhalten. Bitte versuche es erneut.',
      retry: 'Erneut versuchen',
      denied:
        'Nur Administratoren mit Berechtigung für Vereinseinstellungen dürfen das Teilnehmer-Gedächtnis verwalten.',
      confirmTitle: 'Gedächtnis ausschalten?',
      confirmText:
        'Alle gespeicherten Gedächtnisdaten dieses Vereins werden gelöscht, Einwilligungen widerrufen und Gedächtnis-Zugangslinks gesperrt. Es werden keine Angaben mehr gespeichert oder angeboten. Beim erneuten Einschalten ist eine neue Einwilligung nötig. Bestehende Nennungen bleiben erhalten.',
      cancel: 'Abbrechen',
      disable: 'Ausschalten und Gedächtnis löschen',
      close: 'Schließen',
      back: 'Zurück zu Einstellungen',
    },
  },
  en: {
    metadata: { status: 'translated' },
    messages: {
      title: 'Participant memory',
      description:
        'Reuse your own details for later entries – optional and only within this club.',
      heading: 'Returning participants',
      enabled: 'Offer participant memory',
      on: 'On',
      off: 'Off · default',
      scope:
        'With separate personal consent, participants’ own driver and vehicle details and valid documents are stored for later entries. No health data or third-party details. Other clubs cannot access this data.',
      inactive:
        'When off, no memory offer is shown in the participant area or entry form. Normal entries and participant access remain unchanged.',
      retention: 'Retention after last use',
      months: '{months} months',
      standard: 'Default ({months} months)',
      custom: 'Existing period (approx. {months} months)',
      bounds:
        '12–36 months, default 24 months. Narrower installation limits apply. Memory is deleted after this period without use.',
      future:
        'A changed period applies only to future consents. Existing consents and their deletion periods remain unchanged; previously deleted details are not restored.',
      privacy: 'Optional and club-internal',
      consent:
        'Enabling memory does not replace personal consent. Participants choose whether to reuse details, withdraw consent or delete memory. Existing entries are not changed.',
      save: 'Save changes',
      saving: 'Saving …',
      saved: 'Memory settings saved.',
      loading: 'Loading memory settings …',
      loadError: 'Could not load memory settings.',
      saveError:
        'Could not save this change. Your input is preserved. Please try again.',
      retry: 'Try again',
      denied:
        'Only administrators with permission to manage club settings can manage participant memory.',
      confirmTitle: 'Turn memory off?',
      confirmText:
        'All stored memory data in this club will be deleted, consents withdrawn and memory access links blocked. No details will be stored or offered. Enabling memory again requires fresh consent. Existing entries are preserved.',
      cancel: 'Cancel',
      disable: 'Turn off and delete memory',
      close: 'Close',
      back: 'Back to settings',
    },
  },
} as const;
