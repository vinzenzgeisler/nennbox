import { z } from 'zod';

export const healthResponseSchema = z.object({
  status: z.literal('ok'),
  version: z.string().min(1),
});
export type HealthResponse = z.infer<typeof healthResponseSchema>;
const safeRuntimeUrl = z
  .string()
  .url()
  .refine((value) => {
    try {
      return ['https:', 'http:'].includes(new URL(value).protocol);
    } catch {
      return false;
    }
  });
const hexColor = z.string().regex(/^#[\da-fA-F]{6}$/);
// Runtime brand colors are accepted as source colors and transformed to
// accessible foregrounds at render time; rejecting a brand color would make
// the design inaccessible to organizations without helping them fix it.
const primaryColor = hexColor;
export const HelpLinksSchema = z
  .object({
    documentation: safeRuntimeUrl.default(
      'https://github.com/vinzenzgeisler/nennbox/tree/main/docs',
    ),
    issues: safeRuntimeUrl.default(
      'https://github.com/vinzenzgeisler/nennbox/issues',
    ),
    repository: safeRuntimeUrl.default(
      'https://github.com/vinzenzgeisler/nennbox',
    ),
    releases: safeRuntimeUrl.default(
      'https://github.com/vinzenzgeisler/nennbox/releases',
    ),
  })
  .strict();
export type HelpLinks = z.infer<typeof HelpLinksSchema>;
const brandAccentColor = hexColor;
export const RuntimeBootstrapResponse = z
  .object({
    schemaVersion: z.literal(1),
    configurationVersion: z.string().min(1),
    deploymentMode: z.enum(['community', 'cloud']),
    helpLinks: HelpLinksSchema.default(() => HelpLinksSchema.parse({})),
    organization: z
      .object({
        id: z.string().uuid(),
        slug: z.string().min(1),
        name: z.string().min(1),
      })
      .strict(),
    branding: z
      .object({
        logoUrl: safeRuntimeUrl.nullable(),
        iconUrl: safeRuntimeUrl.nullable().default(null),
        primaryColor,
        accentColor: brandAccentColor,
        contactEmail: z.string().email().nullable(),
        eventImageUrl: safeRuntimeUrl.nullable(),
      })
      .strict(),
    locale: z.string().min(1),
    activeEvent: z
      .object({ id: z.string().uuid(), slug: z.string(), name: z.string() })
      .strict()
      .nullable(),
    capabilities: z.array(z.string()).max(100),
    legalLinks: z
      .array(
        z.object({ label: z.string().min(1), href: safeRuntimeUrl }).strict(),
      )
      .max(20),
  })
  .strict();
export type RuntimeBootstrapResponse = z.infer<typeof RuntimeBootstrapResponse>;
export const RuntimeBootstrapError = z
  .object({ error: z.literal('Runtime unavailable') })
  .strict();
