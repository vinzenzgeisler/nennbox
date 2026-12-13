// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it } from 'vitest';
import { BottomSheet } from '../bottom-sheet/BottomSheet.js';
import { FormDialog } from './FormDialog.js';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

it('keeps the invoice sheet open when Back closes the opt-in booking sheet', async () => {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  function Harness() {
    const [invoice, setInvoice] = useState(true);
    const [booking, setBooking] = useState(false);
    return (
      <>
        <BottomSheet
          open={invoice}
          title="Rechnung"
          closeLabel="Schließen"
          onClose={() => setInvoice(false)}
        >
          <button onClick={() => setBooking(true)}>Buchen</button>
        </BottomSheet>
        <FormDialog
          sheet
          open={booking}
          title="Zahlung buchen"
          closeLabel="Schließen"
          cancelLabel="Abbrechen"
          onClose={() => setBooking(false)}
        >
          <input aria-label="Betrag" />
        </FormDialog>
      </>
    );
  }
  const settle = () => new Promise((resolve) => setTimeout(resolve, 40));
  try {
    act(() => root.render(<Harness />));
    await act(settle);
    const invoiceEntry = history.state.nbSheet;
    act(() =>
      host
        .querySelector<HTMLButtonElement>('.nb-bottom-sheet-body button')!
        .click(),
    );
    await act(settle);
    expect(host.querySelectorAll('dialog')).toHaveLength(2);
    expect(history.state.nbSheet).not.toBe(invoiceEntry);
    await act(async () => {
      history.back();
      await settle();
    });
    expect(host.querySelectorAll('dialog')).toHaveLength(1);
    expect(host.querySelector('h2')!.textContent).toBe('Rechnung');
  } finally {
    act(() => root.unmount());
    host.remove();
  }
});
