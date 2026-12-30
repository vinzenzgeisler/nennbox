import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { EntryResponse } from '@nennbox/contracts';
import {
  EntryPassengerBlocks,
  EntryPassengerSection,
} from './EntryPassengerSection.js';

type Details = NonNullable<EntryResponse['adminDetails']>;
const passenger = {
  firstName: 'Karel',
  lastName: 'Svoboda',
  source: 'registration',
  status: 'completed',
  completedAt: '2026-10-22T10:00:00Z',
  dateOfBirth: '1980-01-02',
  country: 'CZ',
  email: 'karel@example.test',
  phone: '+420 123',
  street: 'Test 1',
  postalCode: '11000',
  city: 'Prag',
  emergencyContactName: null,
  emergencyContactPhone: null,
  linkExpiresAt: null,
  consents: [],
} satisfies NonNullable<Details['passenger']>;
const render = (value: Details['passenger'], locale: 'de' | 'en' = 'de') =>
  renderToStaticMarkup(
    <EntryPassengerSection passenger={value ?? null} locale={locale} />,
  );

describe('Beifahrer card', () => {
  it('uses the UI card, labelled rows and a complete status pill with separate date', () => {
    const html = render(passenger);
    expect(html).toContain('nb-app-section-card');
    expect(html).toContain('nb-field-grid');
    expect(html).toContain('nb-app-pill nb-app-status-zu');
    expect(html).toContain('Daten vollständig</span>');
    expect(html).toContain('<time dateTime="2026-10-22T10:00:00Z">');
    expect(html).toContain('Karel Svoboda');
    expect(html).not.toContain('class="nb-status ');
    expect(html).not.toContain('<button');
  });
  it('keeps a completed status even when a completion timestamp is unavailable', () => {
    expect(render({ ...passenger, completedAt: null })).toContain(
      'Daten vollständig',
    );
  });
  it('keeps the empty state inside the same card, including in the overview blocks', () => {
    const html = render(null);
    expect(html).toContain('nb-app-section-card');
    expect(html).toContain('Kein Beifahrer angegeben.');
    expect(html).not.toContain('<dl');
    const blocks = renderToStaticMarkup(
      <EntryPassengerBlocks details={{ passenger: null } as Details} />,
    );
    expect(blocks).toContain('Kein Beifahrer angegeben.');
  });
  it('shows invitation expiry and outstanding data without a legacy status box', () => {
    const invited = render({
      ...passenger,
      status: 'invited',
      completedAt: null,
      linkExpiresAt: '2027-01-01T10:00:00Z',
    });
    expect(invited).toContain('nb-app-status-vor');
    expect(invited).toContain('Eingeladen');
    expect(invited).toContain('Link offen bis');
    expect(invited).toContain('persönlichen Link');
    expect(
      render({ ...passenger, status: 'recorded', completedAt: null }),
    ).toContain('Daten ausstehend');
  });
  it('provides English complete and empty states', () => {
    expect(render(passenger, 'en')).toContain('Data complete');
    expect(render(null, 'en')).toContain('No co-driver provided.');
  });
});
