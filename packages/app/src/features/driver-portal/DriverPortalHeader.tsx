import { Button, Wordmark } from '@nennbox/ui';
import { portalTranslations } from './portalTranslations.js';

export function DriverPortalHeader({
  locale,
  setLocale,
}: {
  locale: 'de' | 'en';
  setLocale: (locale: 'de' | 'en') => void;
}) {
  return (
    <header className="driver-portal-header">
      <Wordmark variant="on-green" />
      <span>{portalTranslations[locale].header}</span>
      <div className="driver-portal-languages" aria-label="Language">
        {(['de', 'en'] as const).map((language) => (
          <Button
            key={language}
            variant="text"
            aria-pressed={locale === language}
            onClick={() => setLocale(language)}
          >
            {language.toUpperCase()}
          </Button>
        ))}
      </div>
    </header>
  );
}
