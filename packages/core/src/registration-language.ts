import {
  defaultEventLanguages,
  type ParticipantLocale,
} from '@nennbox/contracts';
import { RegistrationUnavailable } from './registration-errors.js';

/** Use the event's offered list, never a system-message locale fallback. */
export function assertRegistrationLanguage(
  event: { languages?: readonly ParticipantLocale[] | undefined },
  language: string,
): void {
  if (
    !(event.languages ?? defaultEventLanguages).some(
      (item) => item === language,
    )
  )
    throw new RegistrationUnavailable('language-not-offered');
}
