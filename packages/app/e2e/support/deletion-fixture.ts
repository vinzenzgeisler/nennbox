import { createHash, randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { adminApiHeaders } from './admin-session.js';
import { ensurePaymentRecipient } from './payment-recipient.js';

/** A fresh event and entry per deletion run: never remove somebody else's demo row. */
export async function deletionFixture(page: Page) {
  const api = process.env.NENNBOX_API_URL ?? 'http://localhost:3000';
  const headers = await adminApiHeaders(page.context());
  const call = async (
    path: string,
    method = 'GET',
    data?: unknown,
    status = 200,
  ) => {
    const response = await page.request.fetch(`${api}${path}`, {
      method,
      headers,
      ...(data === undefined ? {} : { data }),
    });
    expect(response.status(), await response.text()).toBe(status);
    return response.json();
  };
  await ensurePaymentRecipient(call);
  const suffix = randomUUID();
  const slug = `delete-${suffix}`;
  const event = await call(
    '/admin/events',
    'POST',
    {
      slug,
      name: `Löschtest ${suffix}`,
      startsOn: '2027-06-01',
      languages: ['de'],
      endsOn: '2027-06-02',
    },
    201,
  );
  const klass = await call(
    `/admin/events/${event.id}/classes`,
    'POST',
    {
      name: 'Testklasse',
      code: 'TEST',
      vehicleType: 'car',
      sortOrder: 0,
      maxParticipants: 10,
      closed: false,
    },
    201,
  );
  await call(`/admin/events/${event.id}/pricing/${klass.id}`, 'PUT', {
    baseCents: 0,
    additionalEntryAdjustmentCents: 0,
    earlyBirdDeadline: null,
    earlyBirdDiscountCents: 0,
  });
  const text = 'Ich akzeptiere die Teilnahmebedingungen des Löschtests.';
  const hash = createHash('sha256').update(text).digest('hex');
  await call(`/admin/events/${event.id}/consents`, 'PUT', {
    terms: [
      {
        key: 'participation',
        version: '1',
        language: 'de',
        text,
        hash,
        required: true,
      },
    ],
  });
  await call(`/admin/events/${event.id}/registration-form-config`, 'PUT', {
    payments: {
      onlineEnabled: false,
      onlineMethods: [],
      bankTransfer: true,
      onSite: true,
    },
  });
  await call(`/admin/events/${event.id}/transitions`, 'POST', {
    status: 'open',
  });
  const organization = await call('/admin/organization');
  await call(
    `/public/organizations/${organization.id}/events/${slug}/registration/submissions`,
    'POST',
    {
      submissionId: randomUUID(),
      formVersion: '1.0',
      language: 'de',
      eventSlug: slug,
      person: {
        firstName: 'Isolierter',
        lastName: `Löschtest ${suffix}`,
        email: `delete-${suffix}@example.test`,
        dateOfBirth: '1990-01-01',
      },
      entries: [
        {
          classId: klass.id,
          vehicle: {
            make: 'Lancia',
            model: 'Stratos',
            year: 1974,
            registration: null,
          },
        },
      ],
      consents: [{ key: 'participation', version: '1', hash, accepted: true }],
    },
    202,
  );
  return event.id as string;
}
