import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import {
  ParticipantDocumentCard,
  ParticipantDocumentGrid,
  type ParticipantDocumentStatus,
} from './ParticipantDocument.js';

it('provides a responsive grid without inventing interaction or status', () => {
  const html = renderToStaticMarkup(
    <ParticipantDocumentGrid>
      <p>Unterlagen</p>
    </ParticipantDocumentGrid>,
  );
  expect(html).toBe(
    '<div class="nb-participant-document-grid"><p>Unterlagen</p></div>',
  );
});

it.each<[ParticipantDocumentStatus, string]>([
  ['missing', 'Benötigt'],
  ['uploaded', 'Eingegangen'],
  ['rejected', 'Abgelehnt'],
  ['reviewed', 'Geprüft'],
])(
  'renders a labelled document card for %s without admin status markers',
  (status, label) => {
    const html = renderToStaticMarkup(
      <ParticipantDocumentCard
        title="Fahrerlizenz"
        context="Auto · M4"
        status={status}
        statusLabel={label}
      >
        <p>license.pdf</p>
      </ParticipantDocumentCard>,
    );
    expect(html).toContain('nb-participant-card');
    expect(html).toContain('nb-participant-document-status is-' + status);
    expect(html).toContain('>' + label + '</span>');
    expect(html).toContain('Auto · M4');
    expect(html).toContain('license.pdf');
    expect(html).toContain('aria-labelledby=');
    expect(html).not.toContain('nb-status');
  },
);
