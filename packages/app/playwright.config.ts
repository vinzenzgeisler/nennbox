import { defineConfig } from '@playwright/test';

// Specs share one seeded stack and run in parallel workers. Specs that mutate shared rows are
// named `*.destructive.spec.ts` and run in a second project that starts after all others finish.
const destructive = /.*\.destructive\.spec\.ts$/;
const participantMemory =
  /(?:participant-memory|club-memory-settings)\.spec\.ts$/;

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  use: {
    baseURL:
      process.env.NENNBOX_APP_URL ??
      process.env.PLAYWRIGHT_BASE_URL ??
      'http://localhost:5173',
    browserName: 'chromium',
    // The sign-in screen follows the browser language; the suites assert German copy.
    locale: 'de-DE',
    actionTimeout: 15_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'shared-data',
      testIgnore: destructive,
      // Organization-wide memory consent/settings must not race any other spec.
      testMatch:
        /^(?!.*(?:participant-memory|club-memory-settings)\.spec\.ts$).*\.spec\.ts$/,
    },
    {
      name: 'destructive',
      workers: 1,
      testMatch: destructive,
      dependencies: ['shared-data'],
    },
    {
      name: 'participant-memory',
      workers: 1,
      testMatch: participantMemory,
      dependencies: ['destructive'],
    },
  ],
  reporter: [['list']],
  timeout: 30_000,
  // The stack serves the app through the Vite dev server: the first visit of a route compiles it,
  // so a view can need longer than Playwright's 5 s default to appear. Match the action timeout
  // (CI failures were `expect` timeouts of exactly 5000 ms on different specs each run).
  expect: { timeout: 15_000 },
});
