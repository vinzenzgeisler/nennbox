import {
  expect,
  test,
  type APIRequestContext,
  type APIResponse,
  type Locator,
  type Page,
  type Response,
} from '@playwright/test';

/**
 * `POST /public/driver-portal/request` allows 6 requests per client, organization and minute.
 * Parallel workers share both, so a spec can be refused with 429 and a `Retry-After`; a refused
 * request sends no mail. Specs must wait for the real answer and retry only on that status,
 * never guess from page state (a stale error banner looks like a refusal while the request is
 * still running).
 */
const requestPath = '/public/driver-portal/request';
const maxAttempts = 6;

function retryDelayMs(retryAfter: string | undefined) {
  const seconds = Number(retryAfter);
  return (Number.isFinite(seconds) && seconds > 0 ? seconds : 15) * 1000 + 250;
}

/** Waiting out the limit is not test content: give the test exactly that time on top of its own budget. */
function throttled(retryAfter: string | undefined) {
  const delay = retryDelayMs(retryAfter);
  const info = test.info();
  info.setTimeout(info.timeout + delay);
  return delay;
}

/** Click the send button once per allowed attempt and resolve with the API's accepted answer. */
export async function sendParticipantLink(page: Page, send: Locator) {
  const isRequest = (response: Response) =>
    response.request().method() === 'POST' &&
    new URL(response.url()).pathname === requestPath;
  for (let attempt = 1; ; attempt++) {
    const [response] = await Promise.all([
      page.waitForResponse(isRequest),
      send.click(),
    ]);
    if (response.status() !== 429) return response;
    expect(attempt, 'access link request kept being refused').toBeLessThan(
      maxAttempts,
    );
    await page.waitForTimeout(throttled(response.headers()['retry-after']));
  }
}

/** Same for specs that ask the API directly. */
export async function requestParticipantLink(
  request: APIRequestContext,
  api: string,
  data: { eventSlug: string; email: string; locale: 'de' | 'en' },
): Promise<APIResponse> {
  for (let attempt = 1; ; attempt++) {
    const response = await request.post(api + requestPath, { data });
    if (response.status() !== 429) return response;
    expect(attempt, 'access link request kept being refused').toBeLessThan(
      maxAttempts,
    );
    await new Promise((resolve) =>
      setTimeout(resolve, throttled(response.headers()['retry-after'])),
    );
  }
}
