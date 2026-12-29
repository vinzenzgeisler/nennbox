import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  ParticipantBackLink,
  ParticipantCard,
  ParticipantHeading,
  ParticipantLinks,
  ParticipantShell,
} from './Participant.js';

const tabs = [
  { id: 'overview', label: 'Übersicht', href: '/participant' },
  { id: 'entry', label: 'Nennung', href: '/participant/entry' },
];

describe('participant components', () => {
  it('uses ordinary page links with exactly one current page', () => {
    const html = renderToStaticMarkup(
      <ParticipantShell
        brand={<a href="/">Verein</a>}
        tools={<a href="/settings">Zugang</a>}
        tabs={tabs}
        activeTab="entry"
        footer="Kontakt"
      >
        <ParticipantHeading title="Deine Nennung" />
      </ParticipantShell>,
    );
    expect(html).toContain('aria-label="Teilnehmernavigation"');
    expect(html).toContain('href="/participant/entry" aria-current="page"');
    expect(html.match(/aria-current=/g)).toHaveLength(1);
    expect(html).not.toContain('role="tab');
    expect(html).not.toContain('<button');
    expect(html).toContain('<main');
    expect(html).toContain('<footer');
    expect(html.match(/nb-participant-container/g)).toHaveLength(4);
    expect(html).toContain('nb-public-form nb-participant');
  });

  it('does not invent a current page or footer', () => {
    const html = renderToStaticMarkup(
      <ParticipantShell
        brand="Verein"
        tools={null}
        tabs={tabs}
        activeTab="missing"
      >
        Inhalt
      </ParticipantShell>,
    );
    expect(html).not.toContain('aria-current');
    expect(html).not.toContain('<footer');
  });

  it('renders the heading and optional supporting content', () => {
    const html = renderToStaticMarkup(
      <ParticipantHeading
        eyebrow="Bergpreis"
        title="Hallo Paul"
        description="Alles für deinen Start"
        aside={<span>Startnummer</span>}
      />,
    );
    expect(html).toContain('<h1 tabindex="-1">Hallo Paul</h1>');
    expect(html).toContain('Bergpreis');
    expect(html).toContain('Alles für deinen Start');
    expect(html).toContain('nb-participant-heading-aside');
  });

  it('labels cards from their headings and supports emphasis and caller actions', () => {
    const html = renderToStaticMarkup(
      <ParticipantCard
        title="Unterlagen"
        emphasis
        action={<a href="/upload">Hochladen</a>}
      >
        Fahrerlizenz fehlt
      </ParticipantCard>,
    );
    const id = html.match(/<h2 id="([^"]+)"/)?.[1];
    expect(id).toBeTruthy();
    expect(html).toContain('aria-labelledby="' + id + '"');
    expect(html).toContain('nb-participant-card is-emphasis');
    expect(html).toContain('href="/upload"');
  });

  it('omits empty optional card wrappers', () => {
    const html = renderToStaticMarkup(
      <ParticipantCard>Inhalt</ParticipantCard>,
    );
    expect(html).not.toContain('aria-labelledby');
    expect(html).not.toContain('nb-participant-card-title');
    expect(html).not.toContain('nb-participant-card-action');
  });

  it('keeps link labels and descriptions accessible with decorative icons', () => {
    const html = renderToStaticMarkup(
      <ParticipantLinks
        mobileOnly
        label="Bereiche"
        items={[
          {
            label: 'Angaben ändern',
            description: 'Persönliche Daten',
            href: '/edit',
            icon: '✎',
          },
          { label: 'Kontakt', href: 'mailto:office@example.org' },
        ]}
      />,
    );
    expect(html).toContain('nb-participant-links is-mobile-only');
    expect(html).toContain('aria-label="Bereiche"');
    expect(html).toContain('href="/edit"');
    expect(html).toContain('<small>Persönliche Daten</small>');
    expect(html).toContain('aria-hidden="true">✎');
    expect(html).toContain('href="mailto:office@example.org"');
  });

  it('uses caller-supplied back navigation instead of browser history', () => {
    const html = renderToStaticMarkup(
      <ParticipantBackLink href="/participant">
        Zur Übersicht
      </ParticipantBackLink>,
    );
    expect(html).toContain('href="/participant"');
    expect(html).toContain('aria-hidden="true">←');
    expect(html).toContain('Zur Übersicht');
  });
});
