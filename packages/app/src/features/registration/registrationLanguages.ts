import {
  defaultEventLanguages,
  type ParticipantLocale,
} from '@nennbox/contracts';

/** CS/PL remain closed until the complete participant flows are available. */
export function registrationLanguages(
  languages?: readonly ParticipantLocale[],
) {
  return (languages ?? defaultEventLanguages).filter(
    (language): language is 'de' | 'en' =>
      language === 'de' || language === 'en',
  );
}
