import { Hono } from 'hono';
import { describe, expect, it, vi } from 'vitest';
import { staffSessionPolicy } from '@nennbox/core';
import { setStaffSessionCookie } from './staff-session-cookie.js';
import type { StaffEmailCodeHttp } from './staff-auth.js';

describe('staff cookie lifetime across login methods', () => {
  function fixture(rememberMe = true) {
    const restrictToShortSession = vi.fn(async () => {});
    const staff = {
      sessions: { restrictToShortSession },
      sessionSettings: {
        get: async () => ({
          ...staffSessionPolicy,
          absoluteTimeoutMs: 90 * 86_400_000,
        }),
      },
    } as unknown as StaffEmailCodeHttp;
    const app = new Hono();
    app.post('/', async (c) => {
      await setStaffSessionCookie(c, staff, 'a'.repeat(43), rememberMe);
      return c.body(null, 204);
    });
    return { app, restrictToShortSession };
  }
  it('uses the club absolute limit and keeps all secure host-cookie flags', async () => {
    const f = fixture();
    const cookie = (await f.app.request('/', { method: 'POST' })).headers.get(
      'set-cookie',
    );
    expect(cookie).toContain('Max-Age=7776000');
    for (const flag of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/'])
      expect(cookie).toContain(flag);
    expect(cookie).not.toContain('Domain=');
    expect(f.restrictToShortSession).not.toHaveBeenCalled();
  });
  it('opt-out persists the short choice before exposing a browser-session cookie', async () => {
    const f = fixture(false);
    const cookie = (await f.app.request('/', { method: 'POST' })).headers.get(
      'set-cookie',
    );
    expect(f.restrictToShortSession).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(/^[a-f0-9]{64}$/),
    );
    expect(cookie).not.toContain('Max-Age');
    expect(cookie).not.toContain('Expires');
  });
});
