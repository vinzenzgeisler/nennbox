import {
  legalSettingsHref,
  legalTitles,
  type LegalKind,
} from './legalTexts.js';
export function LegalEnablingHint({ kind }: { kind: LegalKind }) {
  return (
    <p>
      Vor dem Aktivieren die passenden Rechtstexte prüfen und ausdrücklich
      übernehmen:{' '}
      <a href={legalSettingsHref(kind)}>
        Einstellungen · Rechtstexte · {legalTitles[kind]}
      </a>
      . Vorlage, keine Rechtsberatung.
    </p>
  );
}
