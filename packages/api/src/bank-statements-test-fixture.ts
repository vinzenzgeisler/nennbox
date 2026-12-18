import { readFileSync } from 'node:fs';
import { vi } from 'vitest';
import { Hono } from 'hono';
import {
  createRequestContext,
  organizationId,
  permissionsForRole,
  type MembershipRole,
} from '@nennbox/core';
import { registerBankStatementRoutes } from './routes/bank-statements.js';
import type { ApiRoutesContext } from './routes/context.js';
import { requestBodyLimit } from './request-body-limit.js';

export const event = '20000000-0000-4000-8000-000000000001';
export const line = '20000000-0000-4000-8000-000000000002';
export const invoice = '20000000-0000-4000-8000-000000000003';
export const base = `/admin/events/${event}/payments/bank`;
export const fixture = (name: string) =>
  readFileSync(
    new URL(
      `../../core/src/payments/bank/fixtures/bank/${name}`,
      import.meta.url,
    ),
  );

export function setup(role: MembershipRole = 'cashier', transfer = true) {
  const app = new Hono();
  app.use('*', requestBodyLimit);
  const ctx = createRequestContext({
    deploymentMode: 'cloud',
    organizationId: organizationId('10000000-0000-4000-8000-000000000001'),
    permissions: permissionsForRole(role),
    capabilities: new Set(),
    correlationId: 'test',
    subject: { issuer: 'test', subject: 'kasse' },
  });
  const bank = {
    knownCount: vi.fn(async () => 1),
    importLines: vi.fn(async () => ({
      importId: line,
      added: 1,
      duplicates: 0,
      skipped: 0,
    })),
    list: vi.fn(async () => ({
      counts: {},
      openCents: 0,
      items: [],
      total: 0,
    })),
    confirm: vi.fn(async () => ({ ok: true as const, paymentId: line })),
    ignore: vi.fn(async () => ({ ok: true as const })),
    reopen: vi.fn(async () => ({ ok: true as const })),
  };
  registerBankStatementRoutes({
    app,
    deps: {
      paymentsArea: {
        bank,
        activeMethods: async () => ({
          transfer,
          online: false,
          onsite: false,
        }),
      },
    },
    requireMember: async (_request: Request, permission?: string) =>
      !permission || ctx.permissions.has(permission)
        ? { ok: true, context: ctx }
        : { ok: false, status: 403, error: 'Forbidden' },
  } as unknown as ApiRoutesContext);
  return { app, bank };
}
export const upload = (name: string, mapping?: unknown, bytes?: Uint8Array) => {
  const form = new FormData();
  form.set('file', new File([Uint8Array.from(bytes ?? fixture(name))], name));
  if (mapping) form.set('mapping', JSON.stringify(mapping));
  return { method: 'POST', body: form };
};
export const post = (body: unknown) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});
