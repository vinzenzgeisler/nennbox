import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { Field, FieldTextarea, SelectField } from './Field.js';
it('associates labels with single-line and select controls', () => {
  expect(renderToStaticMarkup(<Field label="Name" />)).toContain('Name');
  expect(renderToStaticMarkup(<SelectField label="Class" />)).toContain(
    '<select',
  );
});

it('keeps regular field errors nonmodal by default', () => {
  const html = renderToStaticMarkup(
    <Field label="Name" error="Erforderlich" />,
  );
  expect(html).toContain('aria-invalid="true"');
  expect(html).toContain('Erforderlich');
  expect(html).not.toContain('role="alert"');
});

it('announces inline errors and connects them to the invalid control', () => {
  const html = renderToStaticMarkup(
    <Field
      id="security-code"
      label="Code"
      error="Code ungültig"
      announceError
    />,
  );
  expect(html).toContain('aria-invalid="true"');
  expect(html).toContain('aria-describedby="security-code-error"');
  expect(html).toContain('id="security-code-error" role="alert"');
  expect(html).toContain('Code ungültig');
  expect(
    renderToStaticMarkup(<Field label="Code" hint="Sechs Stellen" />),
  ).not.toContain('role="alert"');
});

it('renders a labelled multi-line field with feedback wiring', () => {
  const html = renderToStaticMarkup(
    <FieldTextarea label="History" error="Too long" />,
  );
  expect(html).toContain('<textarea');
  expect(html).toContain('aria-invalid="true"');
  expect(html).toContain('-error');
});
