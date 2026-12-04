import { describe, expect, it } from 'vitest';
import { defaultParticipantNotificationSettings } from '@nennbox/core';
import { defaultMailTemplate, renderMailTemplate } from './mail.js';

const values = {
  recipientName: 'Sam Beispiel',
  eventName: 'Rallye',
  portalUrl: 'https://example.test/events/rallye/my-entry',
  reason: '',
  amount: '',
};

describe('participant status mail wording', () => {
  it('announces an accepted entry with the administration wording', () => {
    const template = defaultMailTemplate('accepted', 'de');
    const rendered = renderMailTemplate(template, 'accepted', values);
    expect(rendered.subject).toBe('Deine Nennung ist zugelassen: Rallye');
    expect(rendered.text).toContain('deine Nennung ist zugelassen');
    expect(`${rendered.subject}${rendered.text}${rendered.html}`).not.toMatch(
      /angenommen/i,
    );
  });
  it('links to the entry plainly in text and as a button in HTML', () => {
    for (const key of ['accepted', 'rejected', 'refund'] as const) {
      const rendered = renderMailTemplate(
        defaultMailTemplate(key, 'de'),
        key,
        values,
      );
      expect(rendered.text).toContain(`Zu deiner Nennung: ${values.portalUrl}`);
      expect(rendered.text).not.toMatch(/Zugangslink|auf Anfrage/);
      expect(rendered.html).toContain(`<a href="${values.portalUrl}"`);
      expect(rendered.html).toMatch(/>Zu deiner Nennung<\/span>/);
      expect(rendered.html).not.toMatch(/Zugangslink|auf Anfrage/);
    }
  });
  it('uses the same link wording in the saved defaults', () => {
    const defaults = defaultParticipantNotificationSettings();
    expect(defaults.accepted.de.text).toContain(
      'Zu deiner Nennung: {{portalUrl}}',
    );
    expect(defaults.accepted.de.subject).toBe(
      'Deine Nennung ist zugelassen: {{eventName}}',
    );
  });
});

describe('participant status mail safety', () => {
  it('escapes participant-controlled values in HTML, including inside the link', () => {
    const rendered = renderMailTemplate(
      defaultMailTemplate('document-rejected', 'de'),
      'document-rejected',
      {
        ...values,
        recipientName: '<img src=x onerror=alert(1)>',
        eventName: '"><script>alert(2)</script>',
        reason: '<b>Reason</b> & more',
        portalUrl: 'https://example.test/a?x="1"&y=<2>',
      },
    );
    expect(rendered.html).not.toMatch(/<img|<script|<b>/);
    expect(rendered.html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(rendered.html).toContain('&lt;b&gt;Reason&lt;/b&gt; &amp; more');
    expect(rendered.html).toContain(
      'href="https://example.test/a?x=&quot;1&quot;&amp;y=&lt;2&gt;"',
    );
  });
  it('keeps line breaks in participant-controlled values out of the subject', () => {
    const rendered = renderMailTemplate(
      defaultMailTemplate('accepted', 'de'),
      'accepted',
      {
        ...values,
        eventName: 'Rallye\r\nBcc: attacker@example.test',
        recipientName: 'Sam\nBcc: other@example.test',
      },
    );
    expect(rendered.subject).not.toMatch(/[\r\n]/);
    expect(rendered.subject).toContain('Rallye');
    expect(rendered.subject).toContain('Bcc: attacker@example.test');
  });
  it('strips line breaks from the subject of every template', () => {
    const rendered = renderMailTemplate(
      defaultMailTemplate('message-campaign', 'de'),
      'message-campaign',
      { subject: 'Hallo\r\nBcc: x@example.test\u2028zwei', body: 'Text' },
    );
    expect(rendered.subject).not.toMatch(/[\r\n\u2028\u2029]/);
  });
});
