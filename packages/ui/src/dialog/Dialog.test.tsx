import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { Dialog } from './Dialog.js';
import { Field } from '../field/Field.js';
it('provides a public participant surface and associated field errors without changing native dialog semantics', () => {
  const html = renderToStaticMarkup(
    <Dialog
      appearance="participant"
      open
      title="Zugang bestätigen"
      closeLabel="Schließen"
      onClose={vi.fn()}
    >
      <Field
        label="Postleitzahl der Nennung"
        error="Bitte prüfe deine Angabe."
        announceError
      />
    </Dialog>,
  );
  expect(html).toContain('class="nb-participant-dialog"');
  expect(html).toContain('aria-invalid="true"');
  const errorId = html.match(/aria-describedby="([^"]+)"/)?.[1];
  expect(errorId).toBeTruthy();
  expect(html).toContain('id="' + errorId + '"');
  expect(html).toContain('role="alert"');
  expect(html).not.toContain('class="nb-dialog"');
});
it('renders a labelled native modal dialog', () => {
  const html = renderToStaticMarkup(
    <Dialog open title="Bestätigen" closeLabel="Schließen" onClose={vi.fn()}>
      Text
    </Dialog>,
  );
  expect(html).toContain('<dialog');
  expect(html).toMatch(/aria-labelledby="([^"]+)"/);
  expect(html).toMatch(/id="([^"]+)"/);
});
