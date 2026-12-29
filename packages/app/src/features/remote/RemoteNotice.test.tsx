import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { LoadingNotice, RemoteError } from './RemoteNotice.js';
import { MessageOutbox } from '../messages/MessageOutbox.js';

it('uses a stable shared skeleton instead of a text-only loading paragraph', () => {
  const html = renderToStaticMarkup(<LoadingNotice subject="Die Buchungen" />);
  expect(html).toContain('nb-skeleton');
  expect(html).toContain('Die Buchungen wird geladen');
  expect(html).toContain('aria-busy="true"');
});
it('offers retry only for transient failures, not forbidden resources', () => {
  const retry = () => {};
  expect(
    renderToStaticMarkup(
      <RemoteError
        appDesign
        subject="Zahlungen"
        kind="unavailable"
        onRetry={retry}
      />,
    ),
  ).toContain('Erneut versuchen');
  expect(
    renderToStaticMarkup(
      <RemoteError
        appDesign
        subject="Zahlungen"
        kind="forbidden"
        onRetry={retry}
      />,
    ),
  ).not.toContain('<button');
});
it('does not claim the outbox is empty while loading or failed', () => {
  for (const props of [
    { loading: true },
    { loadError: 'Laden fehlgeschlagen' },
  ]) {
    const html = renderToStaticMarkup(
      <MessageOutbox campaigns={[]} onChanged={() => {}} {...props} />,
    );
    expect(html).not.toContain('Noch keine Nachrichten versendet.');
  }
  expect(
    renderToStaticMarkup(<MessageOutbox campaigns={[]} onChanged={() => {}} />),
  ).toContain('Verfasse oben eine Nachricht');
});
