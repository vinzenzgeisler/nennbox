import { configDefaults, defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
// Local development only: the browser talks same-origin and Vite forwards API routes.
const apiTarget = process.env.NENNBOX_API_URL ?? 'http://127.0.0.1:3000';
// The OIDC callback must be served by the SPA, not forwarded to the API.
const apiRoutes = [
  '/runtime',
  '/auth/config',
  '/auth/email-code',
  '/auth/identity',
  '/auth/logout',
  '/auth/passkeys',
  '/auth/password',
  '/auth/profile',
  '/auth/step-up',
  '/auth/setup',
  '/auth/session',
  '/auth/invitations/redeem',
  '/admin',
  '/public',
  '/health',
];

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: Object.fromEntries(
      apiRoutes.map((route) => [
        route,
        { target: apiTarget, changeOrigin: false },
      ]),
    ),
  },
  test: {
    environment: 'jsdom',
    exclude: [...configDefaults.exclude, 'e2e/**'],
  },
});
