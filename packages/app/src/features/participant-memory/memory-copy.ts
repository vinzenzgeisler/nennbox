import type { MessageCatalog, ParticipantLocale } from '@nennbox/contracts';

const de = {
  name: 'Name',
  address: 'Anschrift',
  phone: 'Telefon',
  licence: 'Fahrerlizenz',
  vehicle: 'Fahrzeug',
  details: 'Details prüfen',
  more: 'Mehr anzeigen',
  consentSummary:
    'Dieser Verein darf deine eigenen Fahrer- und Fahrzeugangaben sowie gültige Unterlagen für spätere Nennungen merken. Das ist freiwillig und unabhängig von deiner aktuellen Nennung; du kannst jederzeit widerrufen und löschen. Keine Gesundheitsdaten, keine Angaben anderer Personen und kein Zugriff durch andere Vereine.',
} as const;
export const memoryCopy = {
  de: { metadata: { status: 'source' }, messages: de },
  en: {
    metadata: { status: 'translated' },
    messages: {
      name: 'Name',
      address: 'Address',
      phone: 'Phone',
      licence: 'Driver licence',
      vehicle: 'Vehicle',
      details: 'Review details',
      more: 'Show more',
      consentSummary:
        'This club may remember your own driver and vehicle details and valid documents for later entries. This is optional and separate from your current entry; you can withdraw and delete at any time. No health data, no other people’s details and no access by other clubs.',
    },
  },
  cs: {
    metadata: {
      status: 'machine-review-pending',
      note: 'Prüfung durch Muttersprachler ausstehend',
    },
    messages: {
      name: 'Jméno',
      address: 'Adresa',
      phone: 'Telefon',
      licence: 'Licence jezdce',
      vehicle: 'Vozidlo',
      details: 'Zkontrolovat podrobnosti',
      more: 'Zobrazit více',
      consentSummary:
        'Tento klub si může zapamatovat vaše vlastní údaje jezdce a vozidla a platné doklady pro příští přihlášky. Je to dobrovolné a nezávislé na aktuální přihlášce; souhlas můžete kdykoli odvolat a údaje smazat. Žádné zdravotní údaje, údaje jiných osob ani přístup jiných klubů.',
    },
  },
  pl: {
    metadata: {
      status: 'machine-review-pending',
      note: 'Prüfung durch Muttersprachler ausstehend',
    },
    messages: {
      name: 'Imię i nazwisko',
      address: 'Adres',
      phone: 'Telefon',
      licence: 'Licencja kierowcy',
      vehicle: 'Pojazd',
      details: 'Sprawdź szczegóły',
      more: 'Pokaż więcej',
      consentSummary:
        'Ten klub może zapamiętać twoje własne dane kierowcy i pojazdu oraz ważne dokumenty do kolejnych zgłoszeń. Jest to dobrowolne i niezależne od bieżącego zgłoszenia; możesz w każdej chwili wycofać zgodę i usunąć dane. Bez danych zdrowotnych, danych innych osób ani dostępu innych klubów.',
    },
  },
} as const satisfies Record<ParticipantLocale, MessageCatalog<keyof typeof de>>;
