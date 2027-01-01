import { entryInlineCopy } from '../packages/app/src/features/entries/detail/entry-inline-copy.js';
import { entryColumnCopy } from '../packages/app/src/features/entries/entry-column-copy.js';
import { passengerCopy } from '../packages/app/src/features/entries/detail/passenger-copy.js';
import { appearanceCopy } from '../packages/app/src/features/appearance/appearance-copy.js';
import { checkCatalogs } from '../packages/contracts/src/i18n/check-catalogs.js';
import { registrationValidationCatalogs } from '../packages/contracts/src/i18n/registration-validation.js';
import { distinctParticipantCatalogs } from '../packages/contracts/src/i18n/distinct-participants.js';
import { memoryCopy } from '../packages/app/src/features/participant-memory/memory-copy.js';
import { clubMemoryCopy } from '../packages/app/src/features/participant-memory/club-memory-copy.js';
import { sessionLifetimeCopy } from '../packages/app/src/features/security/session-lifetime-copy.js';

// Register every migrated catalog here; legacy dictionaries are migrated view by view.
const catalogs = {
  'participant-memory': memoryCopy,
  'registration-validation': registrationValidationCatalogs,
  'distinct-participants': distinctParticipantCatalogs,
};
const errors = Object.entries(catalogs).flatMap(([name, catalog]) =>
  checkCatalogs(name, catalog),
);
errors.push(...checkCatalogs('club-memory', clubMemoryCopy, ['de', 'en']));
errors.push(
  ...checkCatalogs('session-lifetime', sessionLifetimeCopy, ['de', 'en']),
);
errors.push(...checkCatalogs('appearance', appearanceCopy, ['de', 'en']));
errors.push(...checkCatalogs('entry-passenger', passengerCopy, ['de', 'en']));
errors.push(...checkCatalogs('entry-inline', entryInlineCopy, ['de', 'en']));
errors.push(...checkCatalogs('entry-columns', entryColumnCopy, ['de', 'en']));
if (errors.length) {
  console.error(errors.join('\n'));
  process.exitCode = 1;
} else {
  console.log(
    'i18n catalogs complete: ' +
      Object.keys(catalogs).join(', ') +
      ' (de, en, cs, pl)',
  );
}
