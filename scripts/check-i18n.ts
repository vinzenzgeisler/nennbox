import { checkCatalogs } from '../packages/contracts/src/i18n/check-catalogs.js';
import { registrationValidationCatalogs } from '../packages/contracts/src/i18n/registration-validation.js';
import { distinctParticipantCatalogs } from '../packages/contracts/src/i18n/distinct-participants.js';
import { memoryCopy } from '../packages/app/src/features/participant-memory/memory-copy.js';

// Register every migrated catalog here; legacy dictionaries are migrated view by view.
const catalogs = {
  'participant-memory': memoryCopy,
  'registration-validation': registrationValidationCatalogs,
  'distinct-participants': distinctParticipantCatalogs,
};
const errors = Object.entries(catalogs).flatMap(([name, catalog]) =>
  checkCatalogs(name, catalog),
);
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
