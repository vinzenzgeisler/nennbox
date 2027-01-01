import { expect, it } from 'vitest';
import {
  defaultRegistrationFormConfig,
  mergeRegistrationFormConfig,
  RegistrationFormConfigPatchSchema,
  RegistrationFormConfigSchema,
} from './registration-config.js';
it('keeps event branding sparse and inherits untouched values without inventing asset overrides', () => {
  const patch = RegistrationFormConfigPatchSchema.parse({
    branding: { primaryColor: '#123456' },
  });
  expect(patch).toEqual({ branding: { primaryColor: '#123456' } });
  const inherited = {
    ...defaultRegistrationFormConfig,
    branding: {
      ...defaultRegistrationFormConfig.branding,
      logoLightObjectId: '00000000-0000-4000-8000-000000000001',
    },
  };
  expect(mergeRegistrationFormConfig(inherited, patch).branding).toEqual({
    ...inherited.branding,
    primaryColor: '#123456',
  });
  expect(
    RegistrationFormConfigSchema.safeParse({
      ...inherited,
      branding: patch.branding,
    }).success,
  ).toBe(false);
});
