import { describe, expect, it } from 'vitest';
import {
  RegistrationBrandingSchema,
  RegistrationFormConfigPatchSchema,
  RegistrationFormConfigSchema,
  defaultRegistrationFormConfig,
  mergeRegistrationFormConfig,
} from './registration-config.js';

const icon = '10000000-0000-4000-8000-000000000001';
describe('appearance branding compatibility and inheritance', () => {
  it('reads existing branding without requiring a data migration', () => {
    const { iconObjectId: _icon, ...legacy } =
      defaultRegistrationFormConfig.branding;
    expect(_icon).toBeNull();
    expect(RegistrationBrandingSchema.parse(legacy).iconObjectId).toBeNull();
    expect(
      RegistrationFormConfigSchema.parse({
        ...defaultRegistrationFormConfig,
        branding: legacy,
      }).branding.iconObjectId,
    ).toBeNull();
  });
  it('inherits the club icon and retains it when an event changes a color', () => {
    const base = {
      ...defaultRegistrationFormConfig,
      branding: {
        ...defaultRegistrationFormConfig.branding,
        iconObjectId: icon,
      },
    };
    const patch = RegistrationFormConfigPatchSchema.parse({
      branding: { ...base.branding, primaryColor: '#FFFFFF' },
    });
    expect(mergeRegistrationFormConfig(base, patch).branding).toMatchObject({
      iconObjectId: icon,
      primaryColor: '#FFFFFF',
    });
    expect(RegistrationFormConfigPatchSchema.parse({})).not.toHaveProperty(
      'branding',
    );
  });
  it('supports an explicit event icon override and explicit removal', () => {
    const base = {
      ...defaultRegistrationFormConfig,
      branding: {
        ...defaultRegistrationFormConfig.branding,
        iconObjectId: icon,
      },
    };
    expect(
      mergeRegistrationFormConfig(base, {
        branding: { ...base.branding, iconObjectId: null },
      }).branding.iconObjectId,
    ).toBeNull();
    expect(mergeRegistrationFormConfig(base, {}).branding.iconObjectId).toBe(
      icon,
    );
  });
  it('rejects invalid object references but accepts low-contrast source colors', () => {
    expect(
      RegistrationBrandingSchema.safeParse({
        ...defaultRegistrationFormConfig.branding,
        iconObjectId: 'https://external.test/icon.png',
      }).success,
    ).toBe(false);
    expect(
      RegistrationBrandingSchema.safeParse({
        ...defaultRegistrationFormConfig.branding,
        primaryColor: '#FFFFFF',
        accentColor: '#FFFFFF',
      }).success,
    ).toBe(true);
  });
});
