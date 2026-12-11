// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { BankImport } from './BankImport.js';
import { bankApi, type BankPreview, type CsvMapping } from './bankApi.js';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('./bankApi.js', () => ({
  bankApi: { preview: vi.fn(), importFile: vi.fn() },
}));
const mapping: CsvMapping = {
  headerRow: 0,
  date: 0,
  amount: 1,
  credit: null,
  remittance: [2],
  payerName: null,
  payerIban: null,
  currency: null,
  bankReference: null,
  indicator: 3,
  status: 4,
};
const preview: BankPreview = {
  format: 'csv',
  needsMapping: false,
  credits: 1,
  skipped: 1,
  duplicates: 0,
  totalCents: 9000,
  sample: [],
  preview: {
    headers: [
      'Buchungstag',
      'Betrag',
      'Verwendungszweck',
      'Soll/Haben',
      'Status',
    ],
    headerRow: 0,
    mapping,
    sample: [],
  },
};
let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;
beforeEach(() => {
  vi.clearAllMocks();
  window.matchMedia = (() => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof window.matchMedia;
  vi.mocked(bankApi.preview).mockImplementation(
    async (_event, _file, chosen) => ({
      ok: true,
      body: {
        ...preview,
        preview: { ...preview.preview!, mapping: chosen ?? mapping },
      },
    }),
  );
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});
it.each(['indicator', 'status'] as const)(
  'warns persistently when the detected %s safety column is disabled, resets for another file',
  async (field) => {
    await act(async () => {
      root.render(<BankImport eventId="ev" onImported={vi.fn()} />);
    });
    const file = host.querySelector('input[type="file"]')!;
    const choose = async () => {
      await act(async () => {
        Object.defineProperty(file, 'files', {
          configurable: true,
          value: [new File(['csv'], 'bank.csv')],
        });
        file.dispatchEvent(new Event('change', { bubbles: true }));
      });
    };
    await choose();
    expect(host.textContent).not.toContain('Schutz deaktiviert');
    const select =
      host.querySelectorAll('select')[field === 'indicator' ? 4 : 5]!;
    await act(async () => {
      select.value = '';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(host.textContent).toContain('Schutz deaktiviert');
    expect(host.textContent).toContain(
      field === 'indicator' ? 'Belastungen' : 'vorgemerkte',
    );
    // Preview responses must not replace the original detected safety columns.
    const other = host.querySelectorAll('select')[3]!;
    await act(async () => {
      other.value = '2';
      other.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(host.textContent).toContain('Schutz deaktiviert');
    await act(async () => {
      select.value = field === 'indicator' ? '3' : '4';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(host.textContent).not.toContain('Schutz deaktiviert');
    await act(async () => {
      select.value = '';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await choose();
    expect(host.textContent).not.toContain('Schutz deaktiviert');
  },
);
