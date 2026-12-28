import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { Field, FieldTextarea, SelectField } from './Field.js';
it('associates labels with single-line and select controls', () => {
  expect(renderToStaticMarkup(<Field label="Name" />)).toContain('Name');
  expect(renderToStaticMarkup(<SelectField label="Class" />)).toContain(
    '<select',
  );
});
it('renders a labelled multi-line field with feedback wiring', () => {
  const html = renderToStaticMarkup(
    <FieldTextarea label="History" error="Too long" />,
  );
  expect(html).toContain('<textarea');
  expect(html).toContain('aria-invalid="true"');
  expect(html).toContain('-error');
});
