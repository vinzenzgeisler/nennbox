import { expect, it } from 'vitest';
import { defaultRegistrationFormConfig as defaults } from '@nennbox/contracts';
import { changedOverrides } from './useRegistrationConfig.js';

it('stores changed rights as sparse overrides without freezing organization defaults for other fields', () => {
  const result = changedOverrides(
    { changeRights: { city: 'locked' } },
    defaults,
    {
      ...defaults,
      changeRights: { ...defaults.changeRights, phone: 'approval' },
    },
  );
  expect(result.changeRights).toEqual({ city: 'locked', phone: 'approval' });
  expect(result.fields).toBeUndefined();
});
