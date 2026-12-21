import type { MessageCatalog, ParticipantLocale } from '../i18n.js';

const de = {
  emergencyContactMatchesDriver:
    'Der Notfallkontakt muss eine andere Person als der Fahrer sein.',
  emergencyPhoneMatchesDriver:
    'Der Notfallkontakt braucht eine andere Telefonnummer als der Fahrer.',
  passengerMatchesDriver:
    'Der Beifahrer muss eine andere Person als der Fahrer sein.',
  passengerMatchesEmergencyContact:
    'Der Beifahrer muss eine andere Person als der Notfallkontakt sein.',
} as const;
export type DistinctParticipantMessageKey = keyof typeof de;

export const distinctParticipantCatalogs = {
  de: { metadata: { status: 'source' }, messages: de },
  en: {
    metadata: { status: 'translated' },
    messages: {
      emergencyContactMatchesDriver:
        'The emergency contact must be someone other than the driver.',
      emergencyPhoneMatchesDriver:
        'The emergency contact needs a different phone number from the driver.',
      passengerMatchesDriver:
        'The passenger must be someone other than the driver.',
      passengerMatchesEmergencyContact:
        'The passenger must be someone other than the emergency contact.',
    },
  },
  cs: {
    metadata: {
      status: 'machine-review-pending',
      note: 'maschinell erstellt, Prüfung durch Muttersprachler ausstehend',
    },
    messages: {
      emergencyContactMatchesDriver:
        'Nouzový kontakt musí být jiná osoba než řidič.',
      emergencyPhoneMatchesDriver:
        'Nouzový kontakt musí mít jiné telefonní číslo než řidič.',
      passengerMatchesDriver: 'Spolujezdec musí být jiná osoba než řidič.',
      passengerMatchesEmergencyContact:
        'Spolujezdec musí být jiná osoba než nouzový kontakt.',
    },
  },
  pl: {
    metadata: {
      status: 'machine-review-pending',
      note: 'maschinell erstellt, Prüfung durch Muttersprachler ausstehend',
    },
    messages: {
      emergencyContactMatchesDriver:
        'Kontakt alarmowy musi być inną osobą niż kierowca.',
      emergencyPhoneMatchesDriver:
        'Kontakt alarmowy musi mieć inny numer telefonu niż kierowca.',
      passengerMatchesDriver: 'Pilot musi być inną osobą niż kierowca.',
      passengerMatchesEmergencyContact:
        'Pilot musi być inną osobą niż kontakt alarmowy.',
    },
  },
} as const satisfies Record<
  ParticipantLocale,
  MessageCatalog<DistinctParticipantMessageKey>
>;
