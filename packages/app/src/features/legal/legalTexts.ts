export const legalTitles = {
  privacy: 'Datenschutz',
  terms: 'Teilnahmebedingungen',
  imprint: 'Impressum',
  health: 'Gesundheitsdaten',
  media: 'Foto- und Mediennutzung',
  memory: 'Teilnehmergedächtnis',
  waiver: 'Haftungsverzicht',
} as const;
export type LegalKind = keyof typeof legalTitles;
export type LegalDocument = {
  kind: LegalKind;
  templateVersion: string;
  suggestedText: string;
  adopted: null | {
    id: string;
    templateVersion: string;
    text: string;
    createdAt: string;
  };
  updateAvailable: boolean;
};
export type LegalTextsResponse = {
  documents: LegalDocument[];
  context: {
    smtpProvider: string | null;
    hostingOperator: string | null;
    participantRetentionMonths: number;
  };
};
export const legalSettingsHref = (kind: LegalKind) =>
  `/app#legal-texts-${kind}`;
