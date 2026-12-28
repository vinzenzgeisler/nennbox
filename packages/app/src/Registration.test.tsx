// @vitest-environment jsdom
import { act, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  defaultRegistrationFormConfig,
  standardRegistrationForm,
} from '@nennbox/contracts';
import {
  estimateRegistrationTotal,
  Registration,
  RegistrationVerification,
} from './Registration.js';
import './styles.css';

const terms = [
  {
    key: 'terms',
    version: 'v1',
    language: 'en' as const,
    text: 'Event-specific legal text',
    hash: 'a'.repeat(64),
  },
  {
    key: 'terms',
    version: 'v1',
    language: 'de' as const,
    text: 'Veranstaltungsbedingungen',
    hash: 'b'.repeat(64),
  },
];
const registrationForm = {
  organization: { name: 'Club', contactEmail: 'club@example.test' },
  form: standardRegistrationForm,
  event: {
    id: '20000000-0000-4000-8000-000000000001',
    slug: 'demo',
    name: 'Demo Event',
    startsOn: '2030-01-01',
    registrationClosesAt: '2029-12-01T18:00:00.000Z',
  },
  currency: 'EUR',
  pricing: [
    {
      classId: '30000000-0000-4000-8000-000000000001',
      baseCents: 12500,
      additionalEntryAdjustmentCents: -1000,
      earlyBirdDeadline: null,
      earlyBirdDiscountCents: 0,
    },
  ],
  registrationFormConfig: {
    ...defaultRegistrationFormConfig,
    customFields: [
      {
        key: 'club_name',
        type: 'text',
        required: true,
        label: { de: 'Verein', en: 'Club' },
      },
    ],
  },
  classes: [
    {
      id: '30000000-0000-4000-8000-000000000001',
      name: 'Touring',
      code: 'T',
      vehicleType: 'car',
      closed: false,
    },
  ],
  consents: terms,
  registrationSettings: {
    sharedContactEmail: 'allowed',
    minimumAge: null,
    guardianRequiredBelowAge: 18,
    maximumClassesPerGroup: 8,
  },
};

afterEach(() => vi.unstubAllGlobals());

describe('public registration UI', () => {
  it('estimates fees from event class pricing rules without inventing missing prices', () => {
    const classId = 'class-a';
    const rules = [
      {
        classId,
        baseCents: 10000,
        additionalEntryAdjustmentCents: -2000,
        earlyBirdDeadline: '2030-01-01T12:00:00.000Z',
        earlyBirdDiscountCents: 1000,
      },
    ];
    expect(
      estimateRegistrationTotal(
        [{ classId }, { classId }],
        rules,
        new Date('2030-01-01T11:00:00.000Z'),
      ),
    ).toBe(16000);
    expect(
      estimateRegistrationTotal([{ classId: 'unpriced' }], rules),
    ).toBeNull();
  });

  it('renders the versioned form with accessible labels and conditionally requests a guardian', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue({ ok: true, json: async () => registrationForm }),
    );
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    try {
      await act(async () =>
        root.render(
          <Registration
            organizationId="10000000-0000-4000-8000-000000000001"
            eventSlug="demo"
            defaultLocale="en"
          />,
        ),
      );
      expect(container.textContent).toContain('Demo Event');
      expect(
        container.querySelector('.registration-event-date')?.textContent,
      ).toBe('January 1, 2030');
      expect(container.textContent).toContain('Deadline');
      expect(container.textContent).toContain('Club');
      const classSelect = container.querySelector('select');
      await act(async () => {
        Object.getOwnPropertyDescriptor(
          HTMLSelectElement.prototype,
          'value',
        )?.set?.call(classSelect, registrationForm.classes[0]!.id);
        classSelect?.dispatchEvent(new Event('change', { bubbles: true }));
      });
      await act(async () =>
        [...container.querySelectorAll('button')]
          .find((button) => button.textContent?.trim().startsWith('Continue: '))
          ?.click(),
      );
      expect(
        Array.from(container.querySelectorAll('label')).some((label) =>
          label.textContent?.includes('First name'),
        ),
      ).toBe(true);
      const germanButton = Array.from(
        container.querySelectorAll('button'),
      ).find((button) => button.getAttribute('aria-label') === 'Deutsch');
      expect(germanButton).toBeTruthy();
      await act(async () => germanButton?.click());
      expect(container.textContent).toContain('Fahrer');
      expect(
        container.querySelector('.registration-event-date')?.textContent,
      ).toBe('1. Januar 2030');
      expect(
        Array.from(container.querySelectorAll('label')).some((label) =>
          label.textContent?.includes('Vorname'),
        ),
      ).toBe(true);
      const englishButton = Array.from(
        container.querySelectorAll('button'),
      ).find((button) => button.getAttribute('aria-label') === 'English');
      await act(async () => englishButton?.click());
      const dobLabel = Array.from(container.querySelectorAll('label')).find(
        (label) => label.textContent?.includes('Date of birth'),
      );
      const dob = dobLabel?.querySelector('input');
      expect(dob).toBeTruthy();
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      )?.set;
      await act(async () => {
        setter?.call(dob, '2015-01-01');
        dob?.dispatchEvent(new Event('input', { bubbles: true }));
        dob?.dispatchEvent(new Event('change', { bubbles: true }));
      });
      expect(container.textContent).toContain('Parent or guardian name');
      expect(container.querySelector('input[type="email"]')).toBeTruthy();
    } finally {
      root.unmount();
      container.remove();
    }
  });

  it('shows a neutral expired-token state and never renders the token', async () => {
    window.history.replaceState(
      {},
      '',
      '/registration/verify?token=secret-test-token',
    );
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ verified: false }),
      }),
    );
    const container = document.createElement('div');
    const root = createRoot(container);
    try {
      await act(async () =>
        root.render(<RegistrationVerification locale="de" />),
      );
      expect(container.textContent).toContain('ungültig oder abgelaufen');
      expect(container.textContent).not.toContain('secret-test-token');
    } finally {
      root.unmount();
      container.remove();
      window.history.replaceState({}, '', '/');
    }
  });

  it('consumes a verification token once under StrictMode', async () => {
    window.history.replaceState({}, '', '/registration/verify?token=one-time');
    const verify = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ verified: true }),
    });
    vi.stubGlobal('fetch', verify);
    const container = document.createElement('div');
    const root = createRoot(container);
    try {
      await act(async () =>
        root.render(
          <StrictMode>
            <RegistrationVerification locale="de" />
          </StrictMode>,
        ),
      );
      expect(verify).toHaveBeenCalledTimes(1);
      expect(container.textContent).toContain('E-Mail bestätigt');
    } finally {
      root.unmount();
      container.remove();
      window.history.replaceState({}, '', '/');
    }
  });
});
