import { z } from 'zod';
import { hexColor } from './branding.js';
import { PaymentsConfigSchema } from './registration-payments-config.js';
import {
  changeRightKeys,
  changeRightsWithDefaults,
  defaultChangeRights,
  fieldChangeRightSchema,
} from './registration-change-rights.js';

export const RegistrationBrandingSchema = z
  .object({
    logoLightObjectId: z.string().uuid().nullable(),
    logoDarkObjectId: z.string().uuid().nullable(),
    iconObjectId: z.string().uuid().nullable().default(null),
    headerImageObjectId: z.string().uuid().nullable(),
    primaryColor: hexColor,
    accentColor: hexColor,
    headingFont: z.enum(['archivo']),
    corners: z.enum(['square', 'rounded']),
  })
  .strict();
export type RegistrationBranding = z.infer<typeof RegistrationBrandingSchema>;
export const RegistrationFieldConfigSchema = z
  .object({
    state: z.enum(['required', 'optional', 'hidden']),
  })
  .strict();
export const registrationFieldKeys = [
  'dateOfBirth',
  'phone',
  'street',
  'postalCode',
  'city',
  'country',
  'emergencyContact',
  'bloodGroup',
  'licenseNumber',
  'publicationPreference',
  'biography',
  'organizerNotes',
  'requestedStartNumber',
  'make',
  'model',
  'year',
  'displacement',
  'cylinders',
  'transponderNumber',
  'vehiclePassNumber',
  'owner',
  'history',
  'vehicleImage',
] as const;
export const RegistrationCustomFieldSchema = z
  .object({
    key: z.string().regex(/^[a-z][a-z0-9_-]{0,39}$/),
    type: z.enum(['text', 'select', 'yes_no', 'file']),
    required: z.boolean(),
    label: z
      .object({
        de: z.string().trim().min(1).max(120),
        en: z.string().trim().min(1).max(120),
      })
      .strict(),
    options: z
      .array(
        z
          .object({
            value: z.string().trim().min(1).max(80),
            label: z
              .object({
                de: z.string().trim().min(1).max(120),
                en: z.string().trim().min(1).max(120),
              })
              .strict(),
          })
          .strict(),
      )
      .max(30)
      .optional(),
  })
  .strict()
  .superRefine((field, ctx) => {
    if (field.type === 'select' && !field.options?.length)
      ctx.addIssue({
        code: 'custom',
        path: ['options'],
        message: 'Select fields require options',
      });
    if (field.type !== 'select' && field.options !== undefined)
      ctx.addIssue({
        code: 'custom',
        path: ['options'],
        message: 'Only select fields accept options',
      });
    if (
      field.options &&
      new Set(field.options.map((option) => option.value)).size !==
        field.options.length
    )
      ctx.addIssue({
        code: 'custom',
        path: ['options'],
        message: 'Duplicate option value',
      });
  });
export type RegistrationCustomField = z.infer<
  typeof RegistrationCustomFieldSchema
>;
export const RegistrationCustomFieldAnswersSchema = z.record(
  z.string().regex(/^[a-z][a-z0-9_-]{0,39}$/),
  z.union([
    z.string().max(2000),
    z.boolean(),
    z
      .object({
        objectId: z.string().uuid(),
        uploadToken: z.string().regex(/^[A-Za-z0-9_-]{40,64}$/),
      })
      .strict(),
  ]),
);
/**
 * Fields added after the first form release stay hidden until an organization or event
 * enables them, so existing forms do not change; date of birth stays required unless
 * explicitly relaxed, because age and guardian checks depend on it.
 */
const hiddenByDefault: readonly string[] = [
  'bloodGroup',
  'licenseNumber',
  'transponderNumber',
  'vehiclePassNumber',
];
export const registrationFieldDefaultState = (key: string) =>
  key === 'dateOfBirth'
    ? 'required'
    : hiddenByDefault.includes(key)
      ? 'hidden'
      : 'optional';
const registrationFieldStateDefaults = (key: string) => ({
  state: registrationFieldDefaultState(key),
});
/**
 * Stored configurations predate newer standard fields: a missing key means the default
 * state, so old organization and event configurations stay valid and keep working.
 */
const fieldsWithDefaults = z.preprocess(
  (value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value))
      return value;
    return {
      ...Object.fromEntries(
        registrationFieldKeys.map((key) => [
          key,
          registrationFieldStateDefaults(key),
        ]),
      ),
      ...value,
    };
  },
  z.record(z.enum(registrationFieldKeys), RegistrationFieldConfigSchema),
);
const registrationFormConfigObject = z
  .object({
    branding: RegistrationBrandingSchema,
    welcomeText: z.string().max(4000),
    organizerNotice: z.string().max(10000),
    fields: fieldsWithDefaults,
    changeRights: changeRightsWithDefaults,
    customFields: z.array(RegistrationCustomFieldSchema).max(30),
    payments: PaymentsConfigSchema.default({
      onlineEnabled: false,
      onlineMethods: [],
      bankTransfer: true,
    }),
    features: z
      .object({
        passenger: z.boolean(),
        spareVehicle: z.boolean(),
        multipleEntries: z.boolean(),
      })
      .strict(),
  })
  .strict();
export const RegistrationFormConfigSchema =
  registrationFormConfigObject.superRefine((config, ctx) => {
    const customFieldKeys = config.customFields.map((field) => field.key);
    if (new Set(customFieldKeys).size !== customFieldKeys.length)
      ctx.addIssue({
        code: 'custom',
        path: ['customFields'],
        message: 'Duplicate custom field key',
      });
  });
export type RegistrationFormConfig = z.infer<
  typeof RegistrationFormConfigSchema
>;
export const RegistrationFormConfigPatchSchema = registrationFormConfigObject
  .partial()
  .extend({
    // Scalar event branding overrides must not copy inherited object references.
    branding: RegistrationBrandingSchema.partial()
      .extend({
        iconObjectId: RegistrationBrandingSchema.shape.iconObjectId
          .removeDefault()
          .optional(),
      })
      .optional(),
    // An event overrides single fields; keys it does not name fall back to the organization.
    fields: z
      .partialRecord(
        z.enum(registrationFieldKeys),
        RegistrationFieldConfigSchema,
      )
      .optional(),
    changeRights: z
      .partialRecord(z.enum(changeRightKeys), fieldChangeRightSchema)
      .optional(),
    // No default here: parsing a patch must never invent an override that freezes the organization's payments.
    payments: registrationFormConfigObject.shape.payments
      .removeDefault()
      .optional(),
  })
  .strict()
  .superRefine((config, ctx) => {
    if (config.customFields) {
      const keys = config.customFields.map((field) => field.key);
      if (new Set(keys).size !== keys.length)
        ctx.addIssue({
          code: 'custom',
          path: ['customFields'],
          message: 'Duplicate custom field key',
        });
    }
  });
export type RegistrationFormConfigPatch = z.infer<
  typeof RegistrationFormConfigPatchSchema
>;
export const defaultRegistrationFormConfig: RegistrationFormConfig = {
  branding: {
    logoLightObjectId: null,
    logoDarkObjectId: null,
    iconObjectId: null,
    headerImageObjectId: null,
    primaryColor: '#193B30',
    accentColor: '#E2531F',
    headingFont: 'archivo',
    corners: 'square',
  },
  welcomeText: '',
  organizerNotice: '',
  fields: Object.fromEntries(
    registrationFieldKeys.map((key) => [
      key,
      registrationFieldStateDefaults(key),
    ]),
  ) as RegistrationFormConfig['fields'],
  changeRights: defaultChangeRights(),
  customFields: [],
  features: { passenger: false, spareVehicle: false, multipleEntries: true },
  payments: { onlineEnabled: false, onlineMethods: [], bankTransfer: true },
};
export function mergeRegistrationFormConfig(
  base: RegistrationFormConfig,
  override?: RegistrationFormConfigPatch | null,
): RegistrationFormConfig {
  if (!override) return base;
  return RegistrationFormConfigSchema.parse({
    ...base,
    ...override,
    branding: { ...base.branding, ...override.branding },
    fields: { ...base.fields, ...override.fields },
    changeRights: { ...base.changeRights, ...override.changeRights },
    features: { ...base.features, ...override.features },
    payments: { ...base.payments, ...override.payments },
  });
}
