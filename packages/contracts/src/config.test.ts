import { describe, expect, it } from 'vitest';
import { isLocalSmtpHost, validateMailConfig } from './config.js';

const base = {
  MAIL_PROVIDER: 'smtp',
  SMTP_PORT: '587',
  SMTP_FROM: 'noreply@example.test',
};

describe('SMTP_ALLOW_INSECURE (plain SMTP only towards a local catcher)', () => {
  it('recognises the Mailpit service and loopback, nothing else', () => {
    for (const host of ['mailpit', 'localhost', '127.0.0.1', '::1', '[::1]'])
      expect(isLocalSmtpHost(host)).toBe(true);
    for (const host of ['smtp.example.org', '10.0.0.5', 'mailpit.evil.test'])
      expect(isLocalSmtpHost(host)).toBe(false);
  });
  it('accepts it for Mailpit and loopback', () => {
    expect(() =>
      validateMailConfig({
        ...base,
        SMTP_HOST: 'mailpit',
        SMTP_ALLOW_INSECURE: 'true',
      }),
    ).not.toThrow();
  });
  it('rejects it for a remote provider so credentials never travel in clear text', () => {
    expect(() =>
      validateMailConfig({
        ...base,
        SMTP_HOST: 'smtp.example.org',
        SMTP_ALLOW_INSECURE: 'true',
      }),
    ).toThrow(/SMTP_ALLOW_INSECURE/);
  });
  it('is off by default', () => {
    expect(
      validateMailConfig({ ...base, SMTP_HOST: 'smtp.example.org' })
        .SMTP_ALLOW_INSECURE,
    ).toBe('false');
  });
});
