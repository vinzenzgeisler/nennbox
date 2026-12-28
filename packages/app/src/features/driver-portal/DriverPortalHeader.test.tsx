import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { DriverPortalBrand, DriverPortalHeader } from './DriverPortalHeader.js';

it('uses configured club branding ahead of the event demo logo', () => {
  const html = renderToStaticMarkup(
    <DriverPortalBrand
      organizationName="MSC Bergland"
      organizationLogo="/club.svg"
      eventSlug="historischer-bergpreis-2027"
    />,
  );
  expect(html).toContain('MSC Bergland');
  expect(html).toContain('src="/club.svg"');
  expect(html).not.toContain('registration-demo-logo');
  expect(
    renderToStaticMarkup(
      <DriverPortalBrand organizationName="" eventSlug="other" />,
    ),
  ).toContain('NENNBOX');
});

it('renders a selected language and visible participant initials', () => {
  const html = renderToStaticMarkup(
    <DriverPortalHeader
      locale="en"
      setLocale={() => {}}
      authenticated
      name="Paul Hagedorn"
    />,
  );
  expect(html).toContain('<select');
  expect(html).toContain('aria-label="Language"');
  expect(html).toContain('value="en" selected=""');
  expect(html).toContain('>PH</a>');
});
