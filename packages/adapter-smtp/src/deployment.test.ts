import { beforeEach, describe, expect, it, vi } from 'vitest';
const { sendMail, createTransport } = vi.hoisted(() => {
  const sendMail = vi.fn(async () => {});
  return { sendMail, createTransport: vi.fn(() => ({ sendMail })) };
});
vi.mock('nodemailer', () => ({ default: { createTransport } }));
import { createSmtpDeploymentMailProvider } from './index.js';
const config = {
  host: 'smtp.example.test',
  port: 587,
  secure: false,
  from: 'noreply@example.test',
};
describe('deployment authentication SMTP port (mocked transport, no network)', () => {
  beforeEach(() => {
    sendMail.mockReset();
    createTransport.mockClear();
  });
  it('reuses bounded SMTP transport and deployment sender without an organization', async () => {
    const provider = createSmtpDeploymentMailProvider(config);
    await provider.send({
      to: 'staff@example.test',
      subject: 'Your sign-in code',
      text: '012345',
      idempotencyKey: 'opaque',
    });
    expect(createTransport).toHaveBeenCalledWith(
      expect.objectContaining({
        connectionTimeout: 30_000,
        socketTimeout: 30_000,
      }),
    );
    expect(sendMail).toHaveBeenCalledWith({
      from: config.from,
      to: 'staff@example.test',
      subject: 'Your sign-in code',
      text: '012345',
    });
  });
  it('delivers club logos as inline CID resources alongside the text alternative', async () => {
    await createSmtpDeploymentMailProvider(config).send({
      to: 'driver@example.test',
      subject: 'Title',
      text: 'Readable copy',
      html: '<img src="cid:club-logo@nennbox" alt="Club">',
      idempotencyKey: 'logo',
      attachments: [
        {
          filename: 'club-logo',
          contentId: 'club-logo@nennbox',
          contentType: 'image/png',
          content: new Uint8Array([1, 2, 3]),
        },
      ],
    });
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        text: 'Readable copy',
        attachments: [
          expect.objectContaining({
            cid: 'club-logo@nennbox',
            contentDisposition: 'inline',
            contentType: 'image/png',
            content: Buffer.from([1, 2, 3]),
          }),
        ],
      }),
    );
  });
  it('exposes only the existing safe error message (worker discards transport causes)', async () => {
    sendMail.mockRejectedValue(new Error('private SMTP body'));
    await expect(
      createSmtpDeploymentMailProvider(config).send({
        to: 'staff@example.test',
        subject: 'test',
        text: '012345',
        idempotencyKey: 'opaque',
      }),
    ).rejects.toMatchObject({
      code: 'unavailable',
      message: 'Mail delivery failed',
    });
  });
  it('requires STARTTLS on port 587 so a stripped upgrade cannot expose credentials', () => {
    createSmtpDeploymentMailProvider(config);
    expect(createTransport).toHaveBeenLastCalledWith(
      expect.objectContaining({
        secure: false,
        requireTLS: true,
        tls: { minVersion: 'TLSv1.2' },
      }),
    );
  });
  it('does not demand STARTTLS on implicit TLS, or when plain SMTP is explicitly allowed for Mailpit', () => {
    createSmtpDeploymentMailProvider({ ...config, port: 465, secure: true });
    expect(createTransport).toHaveBeenLastCalledWith(
      expect.objectContaining({ secure: true, requireTLS: false }),
    );
    createSmtpDeploymentMailProvider({ ...config, allowInsecure: true });
    expect(createTransport).toHaveBeenLastCalledWith(
      expect.objectContaining({ secure: false, requireTLS: false }),
    );
  });
  it('requires explicit complete configuration', () => {
    expect(() =>
      createSmtpDeploymentMailProvider({ ...config, user: 'user' }),
    ).toThrow();
    expect(() =>
      createSmtpDeploymentMailProvider({ ...config, from: '' }),
    ).toThrow();
  });
});
