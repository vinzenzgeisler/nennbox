import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { PhaseBar } from './PhaseBar.js';

const phases = [
  { key: 'a', label: 'Vorbereitung' },
  { key: 'b', label: 'Nennung offen' },
  { key: 'c', label: 'Nennschluss' },
];

it('announces the current phase, marks passed ones and shows the milestone', () => {
  const html = renderToStaticMarkup(
    <PhaseBar
      label="Phasen"
      phases={phases}
      current={1}
      doneLabel="abgeschlossen"
      milestone="Nennschluss in 12 Tagen"
    />,
  );
  expect(html).toContain('aria-label="Phasen"');
  expect(html.match(/aria-current="step"/g)).toHaveLength(1);
  expect(html).toMatch(/aria-current="step" class="is-current"/);
  expect(html.match(/is-done/g)).toHaveLength(1);
  expect(html).toContain('abgeschlossen');
  expect(html).toContain('Nennschluss in 12 Tagen');
});

it('omits the milestone line when there is none', () => {
  const html = renderToStaticMarkup(
    <PhaseBar label="Phasen" phases={phases} current={2} doneLabel="fertig" />,
  );
  expect(html).not.toContain('nb-phasebar-milestone');
  expect(html.match(/is-done/g)).toHaveLength(2);
});
