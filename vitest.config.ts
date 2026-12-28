import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import { defineConfig } from 'vitest/config';
const source = (pkg: string) =>
  fileURLToPath(new URL(`./packages/${pkg}/src/index.ts`, import.meta.url));

// Keep the regular pre-push gates while limiting local review work to named specs.
// CI always runs its normal, complete selection. Empty/invalid filters fail closed.
const localSpecs: unknown =
  !process.env.CI && process.env.NENNBOX_TEST_FILES !== undefined
    ? JSON.parse(process.env.NENNBOX_TEST_FILES)
    : undefined;
if (
  localSpecs !== undefined &&
  (!Array.isArray(localSpecs) ||
    localSpecs.length === 0 ||
    !localSpecs.every(
      (file) =>
        typeof file === 'string' &&
        /^packages\/[\w/.-]+\.test\.tsx?$/.test(file) &&
        !file.includes('..') &&
        existsSync(file),
    ))
)
  throw new Error('NENNBOX_TEST_FILES must name existing package test files.');

export default defineConfig({
  resolve: {
    // Tests run against package sources so they do not depend on a prior build.
    alias: {
      '@nennbox/core': source('core'),
      '@nennbox/ui/registration-preview.css': fileURLToPath(
        new URL('./packages/ui/src/registration/preview.css', import.meta.url),
      ),
      '@nennbox/ui': source('ui'),
      '@nennbox/contracts': source('contracts'),
      '@nennbox/adapter-postgres': source('adapter-postgres'),
      '@nennbox/adapter-stripe': source('adapter-stripe'),
      '@nennbox/adapter-local-storage': source('adapter-local-storage'),
      '@nennbox/artifacts/pdf': fileURLToPath(
        new URL('./packages/artifacts/src/pdf.ts', import.meta.url),
      ),
    },
  },
  test: {
    ...(localSpecs
      ? { include: localSpecs as string[], reporters: ['dot'] }
      : {}),
    // Local worktrees share an 8 GB host; CI runners retain parallel execution.
    maxWorkers: process.env.CI ? 4 : 1,
    exclude: ['**/node_modules/**', '**/dist/**', '**/e2e/**'],
  },
});
