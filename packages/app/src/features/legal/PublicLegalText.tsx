import { useEffect, useState } from 'react';
import { legalTitles, type LegalKind } from './legalTexts.js';

export function PublicLegalText({ kind }: { kind: LegalKind }) {
  const [document, setDocument] = useState<{
    text: string;
    templateVersion: string;
  } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    const language = new URLSearchParams(window.location.search).get(
      'language',
    );
    void fetch(
      `/public/legal-texts/${kind}${language === 'en' ? '?language=en' : ''}`,
      { credentials: 'same-origin' },
    )
      .then(async (response) => {
        if (!response.ok) throw new Error('unavailable');
        const payload = (await response.json()) as {
          text: string;
          templateVersion: string;
        };
        if (active) setDocument(payload);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [kind]);
  return (
    <main className="shell">
      <h1>{legalTitles[kind]}</h1>
      {failed ? (
        <p role="alert">
          Dieser Rechtstext wurde noch nicht veröffentlicht oder ist derzeit
          nicht verfügbar.
        </p>
      ) : !document ? (
        <p role="status">Rechtstext wird geladen …</p>
      ) : (
        <>
          <p>Version: {document.templateVersion}</p>
          <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
            {document.text}
          </div>
        </>
      )}
    </main>
  );
}

export function LegalLinks({ locale = 'de' }: { locale?: string }) {
  return (
    <nav
      aria-label={
        locale === 'de' ? 'Rechtliche Informationen' : 'Legal information'
      }
      style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem' }}
    >
      <a href="/legal/privacy" target="_blank" rel="noreferrer">
        {locale === 'de' ? 'Datenschutz' : 'Privacy'}
      </a>
      <a href="/legal/terms" target="_blank" rel="noreferrer">
        {locale === 'de' ? 'Teilnahmebedingungen' : 'Terms'}
      </a>
      <a href="/legal/imprint" target="_blank" rel="noreferrer">
        {locale === 'de' ? 'Impressum' : 'Imprint'}
      </a>
    </nav>
  );
}
