import { z } from 'zod';
import { hexColor } from './branding.js';

export const RegistrationBrandingSchema = z
  .object({
    logoLightObjectId: z.string().uuid().nullable(),
    logoDarkObjectId: z.string().uuid().nullable(),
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
/**
 * What a participant may change on their own after submitting: freely, only with
 * the office's approval (change request), or not at all. The organization decides
 * per field; the server enforces it (never the portal).
 */
export const fieldChangeRights = ['free', 'approval', 'locked'] as const;
export type FieldChangeRight = (typeof fieldChangeRights)[number];
export const fieldChangeRightSchema = z.enum(fieldChangeRights);
/** Fields the participant portal can change; the key names the stored value. */
export const changeRightKeys = [
  'firstName',
  'lastName',
  'dateOfBirth',
  'country',
  'phone',
  'street',
  'postalCode',
  'city',
  'emergencyContact',
  'licenseNumber',
  'bloodGroup',
  'make',
  'model',
  'year',
  'displacement',
  'cylinders',
  'transponderNumber',
  'vehiclePassNumber',
  'owner',
  'history',
] as const;
export type ChangeRightKey = (typeof changeRightKeys)[number];
/** Health data: collected only with consent; the participant can always delete it, whatever its change right. */
export const healthFieldKeys = ['bloodGroup', 'emergencyContact'] as const;
const lockedByDefault: readonly string[] = [
  'firstName',
  'lastName',
  'dateOfBirth',
];
const freeByDefault: readonly string[] = [
  'country',
  'phone',
  'street',
  'postalCode',
  'city',
  'emergencyContact',
  'bloodGroup',
];
export const defaultFieldChangeRight = (key: string): FieldChangeRight =>
  lockedByDefault.includes(key)
    ? 'locked'
    : freeByDefault.includes(key)
      ? 'free'
      : 'approval';
export const defaultChangeRights = () =>
  Object.fromEntries(
    changeRightKeys.map((key) => [key, defaultFieldChangeRight(key)]),
  ) as Record<ChangeRightKey, FieldChangeRight>;
const changeRightsWithDefaults = z
  .preprocess(
    (value) =>
      value && typeof value === 'object' && !Array.isArray(value)
        ? { ...defaultChangeRights(), ...value }
        : value,
    z.record(z.enum(changeRightKeys), fieldChangeRightSchema),
  )
  .default(defaultChangeRights);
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
/** "Up to `daysBefore` days before the event, give back `percent` %" per tier. */
export const RefundPolicySchema = z
  .object({
    enabled: z.boolean(),
    tiers: z
      .array(
        z
          .object({
            daysBefore: z.number().int().min(0).max(730),
            percent: z.number().int().min(0).max(100),
          })
          .strict(),
      )
      .max(6),
    rejectedPercent: z.number().int().min(0).max(100),
  })
  .strict()
  .refine(
    (policy) =>
      new Set(policy.tiers.map((tier) => tier.daysBefore)).size ===
      policy.tiers.length,
    { message: 'Duplicate refund tier' },
  );
export const onlinePaymentMethods = ['card', 'paypal', 'klarna'] as const;

/**
 * Stored settings of earlier versions: "SEPA direct debit" was a selectable
 * method and "online payment enabled" was implied by a non-empty method list.
 * The dropped method is ignored; a list that still names a method keeps online
 * payment on (restricted to that list), so no club loses a working setup.
 */
function readLegacyPayments(value: unknown): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const { onlineMethods, onlineEnabled, ...rest } = value as Record<
    string,
    unknown
  >;
  if (!Array.isArray(onlineMethods)) return value;
  const methods = onlineMethods.filter((method) => method !== 'sepa_debit');
  return {
    ...rest,
    onlineMethods: methods,
    onlineEnabled:
      typeof onlineEnabled === 'boolean' ? onlineEnabled : methods.length > 0,
  };
}

/**
 * `onlineEnabled` switches online payment on. `onlineMethods` is an optional
 * restriction: empty means the payment provider's own dashboard decides which
 * methods the checkout offers, a non-empty list limits the checkout to them.
 */
const PaymentsConfigSchema = z.preprocess(
  readLegacyPayments,
  z
    .object({
      onlineEnabled: z.boolean(),
      onlineMethods: z.array(z.enum(onlinePaymentMethods)).max(3),
      bankTransfer: z.boolean(),
      refundPolicy: RefundPolicySchema.optional(),
      checkoutLifetimeMinutes: z.number().int().min(30).max(1440).optional(),
    })
    .strict(),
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
