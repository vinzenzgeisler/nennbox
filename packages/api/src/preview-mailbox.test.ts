import { afterEach, describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import { createApp } from './app.js';
import { testDeps } from './testing.js';
import { loadConfig } from './config.js';
import { previewMailboxUrl, readPreviewMail } from './preview-mailbox.js';
import { registerPreviewMailboxRoutes } from './routes/preview-mailbox.js';
import { createOriginGuard } from './origin-guard.js';
import type { ApiRoutesContext } from './routes/context.js';

afterEach(() => vi.unstubAllGlobals());
const flag = {
  NENNBOX_STAGE: 'preview',
  NENNBOX_PREVIEW_MAILBOX_URL: 'http://127.0.0.1:8025',
};
const base = {
  DEPLOYMENT_MODE: 'community',
  DATABASE_URL: 'postgres://localhost/nennbox',
  COMMUNITY_ORGANIZATION_SLUG: 'club',
  COMMUNITY_ORGANIZATION_NAME: 'Club',
  COMMUNITY_ORGANIZATION_TIMEZONE: 'UTC',
  COMMUNITY_ORGANIZATION_LOCALE: 'de',
};

describe('preview mailbox startup and route isolation', () => {
  it('is off by default and the actual application does not mount its endpoint', async () => {
    const app = createApp(
      testDeps({
        config: { deploymentMode: 'community', organizationId: 'org' },
        organizations: { getById: async () => null, update: async () => null },
        events: {
          listByOrganization: async () => [],
          getById: async () => null,
        },
      }),
    );
    expect(
      (await app.request('/public/preview-mailbox', { method: 'POST' })).status,
    ).toBe(404);
    expect(await (await app.request('/auth/config')).json()).not.toHaveProperty(
      'previewMailbox',
    );
    expect(previewMailboxUrl({}, 'cloud')).toBeUndefined();
  });
  it.each([
    'http://8.8.8.8:8025',
    'https://mailpit.example.org',
    'http://169.254.169.254',
    'http://127.0.0.1.evil.test',
    'http://[::ffff:8.8.8.8]',
    'file:///tmp/mail',
    'http://user:pass@127.0.0.1',
    'http://127.0.0.1/path',
    'http://127.0.0.1/?query=x',
  ])('refuses unsafe startup URL %s', (url) => {
    expect(() =>
      loadConfig({ ...base, ...flag, NENNBOX_PREVIEW_MAILBOX_URL: url }),
    ).toThrow(/Preview mailbox/);
  });
  it('refuses cloud and a missing/wrong stage before starting', () => {
    expect(() =>
      loadConfig({ ...base, ...flag, DEPLOYMENT_MODE: 'cloud' }),
    ).toThrow(/Preview mailbox/);
    expect(() =>
      loadConfig({
        ...base,
        NENNBOX_PREVIEW_MAILBOX_URL: flag.NENNBOX_PREVIEW_MAILBOX_URL,
      }),
    ).toThrow(/Preview mailbox/);
    expect(() =>
      loadConfig({ ...base, ...flag, NENNBOX_STAGE: 'production' }),
    ).toThrow(/Preview mailbox/);
  });
  it.each([
    'http://localhost:8025',
    'http://10.1.2.3',
    'http://172.16.0.1',
    'http://192.168.1.2',
    'http://[::1]:8025',
    'http://[fd00::1]',
  ])('accepts private origin %s', (url) => {
    expect(
      previewMailboxUrl(
        { ...flag, NENNBOX_PREVIEW_MAILBOX_URL: url },
        'community',
      ),
    ).toBe(new URL(url).origin);
  });
});

describe('server-side mailbox selection', () => {
  const request = {
    email: 'anna@example.test',
    since: Date.parse('2026-12-12T10:00:00Z'),
    kind: 'code' as const,
  };
  const entry = (ID: string, email: string, offset: number) => ({
    ID,
    To: [{ Address: email }],
    Created: new Date(request.since + offset).toISOString(),
  });
  it('selects only the newest exact recipient after the request, never older mail or another address', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          messages: [
            entry('old', request.email, -1),
            entry('other', 'other@example.test', 5000),
            entry('first', request.email, 1),
            entry('newest', request.email, 2000),
          ],
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          To: [{ Address: request.email }],
          Subject: 'Dein Anmeldecode',
          Text: 'Dein Anmeldecode: 123456.',
        }),
      );
    vi.stubGlobal('fetch', fetch);
    expect(
      await readPreviewMail(flag.NENNBOX_PREVIEW_MAILBOX_URL, request),
    ).toEqual({ code: '123456' });
    expect(fetch.mock.calls[1]![0]).toBe(
      flag.NENNBOX_PREVIEW_MAILBOX_URL + '/api/v1/message/newest',
    );
    expect(fetch.mock.calls[0]![1].redirect).toBe('error');
  });
  it('returns nothing for old messages, even when the recipient matches', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          Response.json({ messages: [entry('old', request.email, -1)] }),
        ),
    );
    expect(
      await readPreviewMail(flag.NENNBOX_PREVIEW_MAILBOX_URL, request),
    ).toBeNull();
  });
  it('does not fall back to an older code when the latest mail is not a sign-in code', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          Response.json({ messages: [entry('new', request.email, 1)] }),
        )
        .mockResolvedValueOnce(
          Response.json({
            To: [{ Address: request.email }],
            Subject: 'Invoice',
            Text: '123456',
          }),
        ),
    );
    expect(
      await readPreviewMail(flag.NENNBOX_PREVIEW_MAILBOX_URL, request),
    ).toBeNull();
  });
  it('returns only the requested event link as a local path, never mail HTML', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          Response.json({ messages: [entry('new', request.email, 1)] }),
        )
        .mockResolvedValueOnce(
          Response.json({
            To: [{ Address: request.email }],
            Text: 'https://preview.example/events/rallye/my-entry#token=secret',
            HTML: '<script>bad</script>',
          }),
        ),
    );
    expect(
      await readPreviewMail(flag.NENNBOX_PREVIEW_MAILBOX_URL, {
        ...request,
        kind: 'link',
        eventSlug: 'rallye',
      }),
    ).toEqual({ link: '/events/rallye/my-entry#token=secret' });
  });
});

it('binds opaque tickets to successful server-observed requests and expires them', async () => {
  let now = Date.now();
  vi.spyOn(Date, 'now').mockImplementation(() => now);
  const app = new Hono();
  registerPreviewMailboxRoutes({
    app,
    deps: { config: { deploymentMode: 'community', ...flag } },
    originGuard: createOriginGuard({}),
  } as ApiRoutesContext);
  app.post('/auth/email-code/request', (c) =>
    c.json({ status: 'accepted' }, 202),
  );
  const result = await app.request('/auth/email-code/request', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'anna@example.test', since: 0 }),
  });
  const ticket = result.headers.get('X-Nennbox-Preview-Request');
  expect(ticket).toMatch(/^[\w-]{32}$/);
  const post = (body: unknown, origin = 'http://localhost') =>
    app.request('/public/preview-mailbox', {
      method: 'POST',
      headers: { origin, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  expect(
    (await post({ ticket: 'invented', email: 'other@example.test' })).status,
  ).toBe(404);
  expect((await post({ ticket }, 'https://foreign.test')).status).toBe(403);
  const fetch = vi.fn().mockResolvedValue(Response.json({ messages: [] }));
  vi.stubGlobal('fetch', fetch);
  const response = await post({ ticket });
  expect(await response.json()).toEqual({});
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(fetch.mock.calls[0]![0]).toContain(
    encodeURIComponent('to:"anna@example.test"'),
  );
  now += 120_001;
  expect((await post({ ticket })).status).toBe(404);
  vi.restoreAllMocks();
});
