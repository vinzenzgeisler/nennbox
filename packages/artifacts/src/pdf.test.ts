import { describe, expect, it, vi } from 'vitest';
import QRCode from 'qrcode';
import { createPaymentReference } from '@nennbox/core';
import { PDFDocument } from 'pdf-lib';
import { createEntryConfirmationPdf } from './pdf.js';
describe('confirmation payment balance', () => {
  it.each([0, 1000])(
    'uses only the actual outstanding %i cents, not the original quote',
    async (outstandingCents) => {
      const qr = vi.spyOn(QRCode, 'toBuffer');
      try {
        const bytes = await createEntryConfirmationPdf({
          eventName: 'Waitlist',
          eventStartsOn: '2030-01-01',
          driverName: 'Test Driver',
          vehicle: 'Car',
          classes: ['Open'],
          priceSnapshot: {
            version: '1',
            currency: 'EUR',
            calculatedAt: '2026-01-01T00:00:00Z',
            totalCents: 4200,
            lines: [],
          },
          outstandingCents,
          paymentRecipient: {
            accountName: 'Club',
            iban: 'DE89370400440532013000',
          },
          paymentReference: createPaymentReference('WAITLIST'),
          bankTransferCapability: true,
          branding: {
            organizationName: 'Club',
            primaryColor: '#174ea6',
            contactEmail: null,
            version: '1',
          },
        });
        const pdf = await PDFDocument.load(bytes);
        expect(pdf.getPageCount()).toBe(1);
        if (outstandingCents === 0) expect(qr).not.toHaveBeenCalled();
        else
          expect(qr).toHaveBeenCalledWith(
            expect.stringContaining('EUR10.00'),
            expect.anything(),
          );
      } finally {
        qr.mockRestore();
      }
    },
  );
});
