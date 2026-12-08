import { describe, expect, it } from 'vitest';
import { renderMailLayout } from './mail-layout.js';
import {
  defaultMailTemplate,
  mailTemplateContracts,
  renderMailTemplate,
} from './mail.js';
import { renderStaffEmailCode } from './staff-email-code.js';

describe('shared system mail layout', () => {
  for (const locale of ['de', 'en'] as const) {
    for (const key of Object.keys(mailTemplateContracts) as Array<
      keyof typeof mailTemplateContracts
    >) {
      it(`wraps ${key} in ${locale} once and retains a text alternative`, () => {
        const values = Object.fromEntries(
          mailTemplateContracts[key].map((name) => [
            name,
            /Url$/.test(name)
              ? 'https://club.example.test/action?x=1&y=2'
              : 'Example',
          ]),
        );
        const mail = renderMailTemplate(
          defaultMailTemplate(key, locale),
          key,
          values,
          { locale },
        );
        expect(mail.html).toMatch(/^<!doctype html>/);
        expect(mail.html.match(/data-mail-layout/g)).toHaveLength(1);
        expect(mail.html).toContain('max-width:600px');
        expect(mail.html).toContain('<!--[if mso]>');
        expect(mail.html).toContain('Arial,Helvetica,sans-serif');
        expect(mail.html).toContain(
          locale === 'de' ? 'Gesendet mit NENNBOX' : 'Sent with NENNBOX',
        );
        expect(mail.text.trim()).not.toBe('');
        expect(mail.text).not.toContain('<table');
        expect(mail.html).not.toMatch(/{{[^}]+}}/);
      });
    }
    it(`wraps the deployment sign-in code in ${locale}`, () => {
      const mail = renderStaffEmailCode('012345', locale);
      expect(mail.html).toContain('data-mail-layout');
      expect(mail.html).toContain('NENNBOX');
      expect(mail.text).toContain('012345');
      expect(mail.html).toContain('012345');
    });
  }
  it('escapes branding, title, fact and notice variables and refuses unsafe presentation URLs', () => {
    const mail = renderMailLayout({
      subject: '<img>\r\nInjected: yes',
      text: 'Readable copy',
      html: '<p>Copy</p><a href="javascript:alert(1)">Unsafe</a>',
      branding: {
        name: '<Club & Co>',
        color: 'red;background:url(evil)',
        logoUrl: 'javascript:alert(1)',
        imprintUrl: 'javascript:alert(1)',
        privacyUrl: 'https://club.example.test/privacy?x=1&y=2',
      },
      facts: [['<label>', '<value>']],
      notice: '<script>notice</script>',
    });
    expect(mail.subject).not.toMatch(/[\r\n]/);
    expect(mail.html).toContain('&lt;Club &amp; Co&gt;');
    expect(mail.html).toContain('&lt;value&gt;');
    expect(mail.html).toContain('&lt;script&gt;notice&lt;/script&gt;');
    expect(mail.html).not.toContain('javascript:');
    expect(mail.html).not.toContain('url(evil)');
    expect(mail.html).toContain(
      'https://club.example.test/privacy?x=1&amp;y=2',
    );
    expect(mail.text).toBe(
      'Readable copy\n\nDatenschutz: https://club.example.test/privacy?x=1&y=2',
    );
  });
  it('keeps introductory copy before facts and the single primary action, independent of custom copy', () => {
    const mail = renderMailLayout({
      subject: 'Title',
      text: 'Copy https://club.example.test',
      html: '<p>Custom introduction</p><p><a href="https://club.example.test">Continue</a></p>',
      branding: { name: 'Club', color: '#FFD400' },
      facts: [['Event', 'Bergpreis']],
      notice: 'Time-limited link',
    });
    expect(mail.html.indexOf('Custom introduction')).toBeLessThan(
      mail.html.indexOf('Bergpreis'),
    );
    expect(mail.html.indexOf('Bergpreis')).toBeLessThan(
      mail.html.indexOf('Time-limited link'),
    );
    expect(mail.html).toContain('mso-padding-alt:14px 22px');
    expect(mail.text).toContain('https://club.example.test');
  });
  it('preserves styled paragraph content and puts facts after table-based introductions', () => {
    const mail = renderMailLayout({
      subject: 'Title',
      text: 'Copy',
      html: '<P style="color:red">Styled introduction</P><table role="presentation"><tr><td>Table introduction</td></tr></table><p><a href="https://club.example.test">Continue</a></p>',
      facts: [['Event', 'Real event']],
    });
    expect(mail.html).toContain(
      '<div style="margin:0 0 16px;color:red">Styled introduction</div>',
    );
    expect(mail.html.indexOf('Table introduction')).toBeLessThan(
      mail.html.indexOf('Real event'),
    );
    expect(mail.html.indexOf('Real event')).toBeLessThan(
      mail.html.indexOf('>Continue<'),
    );
    expect(mail.html).not.toContain('nennbox-primary-action');
  });
  it('provides readable copy even for a missing HTML or plain-text fragment', () => {
    expect(
      renderMailLayout({ subject: 'Title', text: 'Copy <safe>', html: '' })
        .html,
    ).toContain('Copy &lt;safe&gt;');
    expect(
      renderMailLayout({ subject: 'Title', text: '', html: '<p>Copy</p>' })
        .text,
    ).toBe('Copy');
  });
});
