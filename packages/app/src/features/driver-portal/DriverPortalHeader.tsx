import {
  ParticipantAccount,
  ParticipantIdentity,
  ParticipantLanguage,
} from '@nennbox/ui';

export function DriverPortalBrand({
  organizationName,
  organizationLogo,
  eventSlug,
}: {
  organizationName: string;
  organizationLogo?: string | undefined;
  eventSlug: string;
}) {
  return (
    <ParticipantIdentity
      name={organizationName.trim() || 'NENNBOX'}
      logo={
        organizationLogo ??
        (eventSlug === 'historischer-bergpreis-2027'
          ? '/registration-demo-logo.svg'
          : undefined)
      }
    />
  );
}

export function DriverPortalHeader({
  locale,
  setLocale,
  authenticated = false,
  name,
}: {
  locale: 'de' | 'en';
  setLocale: (locale: 'de' | 'en') => void;
  authenticated?: boolean;
  name?: string | undefined;
}) {
  return (
    <>
      <ParticipantLanguage
        label={locale === 'de' ? 'Sprache' : 'Language'}
        value={locale}
        onChange={(value) => setLocale(value === 'en' ? 'en' : 'de')}
        options={[
          { value: 'de', label: 'Deutsch' },
          { value: 'en', label: 'English' },
        ]}
      />
      {authenticated && (
        <ParticipantAccount
          name={name}
          label={locale === 'de' ? 'Einstellungen öffnen' : 'Open settings'}
        />
      )}
    </>
  );
}
