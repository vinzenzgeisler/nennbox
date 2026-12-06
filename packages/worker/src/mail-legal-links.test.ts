import { describe, it, expect } from 'vitest';
import { withLegalLinks } from './mail-legal-links.js';
import { renderMailLayout } from './mail-layout.js';

describe('legal mail footer', () => {
  it('uses the tenant origin for internal legal pages and preserves configured external links', () => {
    const branding = withLegalLinks(
      { name: 'Club A', privacyUrl: 'https://club-a.test/privacy-policy' },
      'https://a.example.test',
    );
    expect(branding?.imprintUrl).toBe('https://a.example.test/legal/imprint');
    expect(branding?.privacyUrl).toBe('https://club-a.test/privacy-policy');
    const mail = renderMailLayout({
      subject: 'Hello',
      text: 'Message',
      html: '',
      branding: branding!,
    });
    expect(mail.html).toContain('https://a.example.test/legal/imprint');
    expect(mail.text).toContain('https://a.example.test/legal/imprint');
    expect(mail.text).toContain('https://club-a.test/privacy-policy');
  });
  it('does not invent a website or tenant when the canonical origin is unavailable', () => {
    expect(withLegalLinks(undefined, null)).toBeUndefined();
  });
});
