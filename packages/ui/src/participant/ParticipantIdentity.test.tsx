import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import {
  ParticipantLanguage,
  ParticipantAccount,
  ParticipantIdentity,
  ParticipantRecord,
} from './ParticipantIdentity.js';
it('keeps the club name and optional decorative logo in a real navigation link', () => {
  const html = renderToStaticMarkup(
    <ParticipantIdentity name="MSC Beispiel" logo="/logo.svg" />,
  );
  expect(html).toContain('href="#portal-overview"');
  expect(html).toContain('MSC Beispiel');
  expect(html).toContain('alt=""');
});
it('makes the avatar a labelled settings link, including an empty-name fallback', () => {
  const html = renderToStaticMarkup(
    <ParticipantAccount name="Paul Hagedorn" label="Einstellungen öffnen" />,
  );
  expect(html).toContain('href="#portal-settings"');
  expect(html).toContain('aria-label="Einstellungen öffnen"');
  expect(html).toContain('>PH</a>');
  expect(
    renderToStaticMarkup(<ParticipantAccount label="Settings" />),
  ).toContain('>↗</a>');
});
it('escapes participant text and only shows supplied record actions', () => {
  const html = renderToStaticMarkup(
    <ParticipantRecord
      title="<script>"
      action={<a href="/upload">Hochladen</a>}
    >
      <p>Fehlt</p>
    </ParticipantRecord>,
  );
  expect(html).toContain('&lt;script&gt;');
  expect(html).not.toContain('<script>');
  expect(html).toContain('href="/upload"');
  expect(html).toContain('Fehlt');
});

it('renders the language choices as a labelled select rather than text buttons', () => {
  const html = renderToStaticMarkup(
    <ParticipantLanguage
      value="de"
      label="Sprache"
      options={[
        { value: 'de', label: 'Deutsch' },
        { value: 'en', label: 'English' },
      ]}
      onChange={() => {}}
    />,
  );
  expect(html).toContain('<select');
  expect(html).toContain('aria-label="Sprache"');
  expect(html).toContain('value="de" selected=""');
  expect(html).not.toContain('<button');
  expect(
    renderToStaticMarkup(
      <ParticipantAccount name="  paul   hagedorn " label="Konto" />,
    ),
  ).toContain('>PH</a>');
});
