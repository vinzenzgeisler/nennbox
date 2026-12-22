import { detectAuthLocale } from '../signin/signin-copy.js';

export function overviewGreeting(
  name?: string | null,
  locale = detectAuthLocale(),
) {
  const firstName = name?.trim().split(/\s+/)[0];
  const greeting = locale === 'en' ? 'Hello' : 'Hallo';
  // An email address or generic sign-in fallback is not the person's first name.
  return firstName &&
    !firstName.includes('@') &&
    !['Angemeldet', 'Signed'].includes(firstName)
    ? greeting + ' ' + firstName
    : greeting;
}
export function OverviewGreeting({
  name,
}: {
  name?: string | null | undefined;
}) {
  return <p className="nb-overview-greeting">{overviewGreeting(name)}</p>;
}
