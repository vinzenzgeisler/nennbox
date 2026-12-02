import { defineConfig } from '@playwright/test';

// Specs share one seeded stack and run in parallel workers. Specs that mutate shared rows are
// named `*.destructive.spec.ts` and run in a second project that starts after all others finish.
const destructive = /.*\.destructive\.spec\.ts$/;

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  use: {
    baseURL:
      process.env.NENNBOX_APP_URL ??
      process.env.PLAYWRIGHT_BASE_URL ??
      'http://127.0.0.1:5173',
    browserName: 'chromium',
    // The sign-in screen follows the browser language; the suites assert German copy.
    locale: 'de-DE',
    actionTimeout: 15_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'shared-data', testIgnore: destructive },
    {
      name: 'destructive',
      workers: 1,
      testMatch: destructive,
      dependencies: ['shared-data'],
    },
  ],
  reporter: [['list']],
  timeout: 30_000,
});
