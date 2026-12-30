import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import {
  RegistrationDetails,
  RegistrationDetail,
} from './RegistrationDetails.js';
it('pairs summary labels and authorized values in a named description list', () => {
  const html = renderToStaticMarkup(
    <RegistrationDetails label="Deine Zahlung">
      <RegistrationDetail label="Fahrer">Max Muster</RegistrationDetail>
      <RegistrationDetail label="Betrag">42,00 €</RegistrationDetail>
    </RegistrationDetails>,
  );
  expect(html).toContain('class="nb-reg-details"');
  expect(html).toContain('aria-label="Deine Zahlung"');
  expect(html).toContain('<dt>Fahrer</dt><dd>Max Muster</dd>');
  expect(html).toContain('<dt>Betrag</dt><dd>42,00 €</dd>');
});
