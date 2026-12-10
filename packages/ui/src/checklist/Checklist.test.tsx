import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { Checklist } from './Checklist.js';

it('speaks the state of each item and exposes the progress as a meter', () => {
  const html = renderToStaticMarkup(
    <Checklist
      label="Einrichtung"
      items={[
        { key: 'a', label: 'Eckdaten', done: true },
        { key: 'b', label: 'Klassen', done: false },
      ]}
      doneText="erledigt"
      openText="offen"
      progressText="1 von 2 erledigt"
    />,
  );
  expect(html).toContain('role="meter"');
  expect(html).toContain('aria-valuenow="1"');
  expect(html).toContain('aria-valuemax="2"');
  expect(html).toContain('aria-valuetext="1 von 2 erledigt"');
  expect(html).toContain('--nb-checklist:50%');
  expect(html).toContain('erledigt');
  expect(html).toContain('offen');
});

it('handles an empty list without dividing by zero', () => {
  const html = renderToStaticMarkup(
    <Checklist
      label="Leer"
      items={[]}
      doneText="a"
      openText="b"
      progressText="0 von 0"
    />,
  );
  expect(html).toContain('--nb-checklist:0%');
});
