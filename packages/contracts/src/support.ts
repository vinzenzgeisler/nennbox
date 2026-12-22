import { z } from 'zod';

export const SupportRequestSchema = z
  .object({
    subject: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .refine((value) =>
        [...value].every(
          (character) =>
            character.charCodeAt(0) >= 32 && character.charCodeAt(0) !== 127,
        ),
      ),
    message: z.string().trim().min(1).max(10000),
  })
  .strict();
export const SupportConfigSchema = z.object({ enabled: z.boolean() });
