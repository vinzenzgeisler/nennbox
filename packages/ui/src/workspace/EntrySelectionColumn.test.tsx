import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { EntryListRow } from './EntryListRow.js';

it('reserves a checkbox cell before the vehicle and keeps it outside the person cell', () => {
  const html = renderToStaticMarkup(
    <table>
      <tbody>
        <EntryListRow
          name="Alex"
          vehicle="BMW"
          className="Classic"
          selectLabel="Alex auswählen"
          status="Offen"
          imageUrl="/vehicle.jpg"
        />
      </tbody>
    </table>,
  );
  const selection = html.indexOf('data-column="selection"');
  const person = html.indexOf('data-column="person"');
  expect(selection).toBeLessThan(person);
  expect(html.slice(selection, person)).toContain('type="checkbox"');
  expect(html.slice(person)).not.toContain('type="checkbox"');
  expect(html.match(/<td/g)).toHaveLength(6);
});

it('draws the selection box with the app checkbox skin and keeps an accessible name', () => {
  const html = renderToStaticMarkup(
    <table>
      <tbody>
        <EntryListRow
          name="Alex"
          vehicle="BMW"
          className="Classic"
          selectLabel="Alex auswählen"
          status="Offen"
        />
      </tbody>
    </table>,
  );
  const cell = html.slice(
    html.indexOf('data-column="selection"'),
    html.indexOf('data-column="person"'),
  );
  expect(cell).toContain('nb-app-checkbox');
  expect(cell).toContain('aria-label="Alex auswählen"');
});

it('never lets the fixed table columns add up past 100% so the checkbox column keeps its width', () => {
  const css = readFileSync(
    new URL('./entry-list-row.css', import.meta.url),
    'utf8',
  );
  const percent = [
    ...css.matchAll(/th:nth-child\((\d)\)\s*\{\s*width:\s*(\d+)%/g),
  ].reduce((sum, match) => sum + Number(match[2]), 0);
  expect(percent).toBeLessThan(70);
  expect(css).toMatch(/th:nth-child\(1\)\s*\{[^}]*width:\s*64px/);
});

it('anchors both vehicle images and empty thumbnails to the name on desktop', () => {
  const css = readFileSync(
    new URL('./entry-list-row.css', import.meta.url),
    'utf8',
  );
  expect(css).toMatch(
    /@media \(width > 860px\)\s*\{\s*\.nb-entry-list-person\s*\{\s*align-items: flex-start;/,
  );
  // The shared flex container anchors both image variants, without changing phones.
  expect(css).toMatch(
    /\.nb-entry-list-person\s*\{\s*display: flex;\s*align-items: center;/,
  );
});
