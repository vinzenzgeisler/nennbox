// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { RegistrationUploadField } from './RegistrationUploadField.js';
import { RegistrationFieldsProvider } from '../../shared/registration-fields/index.js';

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});
function render({
  locale = 'en',
  retained = false,
  uploadedName,
  upload = vi.fn<(file: File) => Promise<void>>().mockResolvedValue(undefined),
}: {
  locale?: 'de' | 'en';
  retained?: boolean;
  uploadedName?: string;
  upload?: (file: File) => Promise<void>;
} = {}) {
  act(() =>
    root.render(
      <RegistrationFieldsProvider locale={locale}>
        <form>
          <RegistrationUploadField
            label="Vehicle photo"
            required
            retained={retained}
            locale={locale}
            upload={upload}
            {...(uploadedName ? { uploadedName } : {})}
          />
        </form>
      </RegistrationFieldsProvider>,
    ),
  );
  return container.querySelector<HTMLInputElement>('input[type="file"]')!;
}
async function select(control: HTMLInputElement, file?: File) {
  Object.defineProperty(control, 'files', {
    configurable: true,
    value: file ? [file] : [],
  });
  await act(async () => {
    control.dispatchEvent(new Event('change', { bubbles: true }));
    control.dispatchEvent(new Event('blur'));
  });
}

it.each(['de', 'en'] as const)(
  'shows a restored upload without a filename and removes the native required constraint (%s)',
  (locale) => {
    const control = render({ locale, retained: true });
    expect(control.required).toBe(false);
    expect(control.accept).toBe('image/png,image/jpeg,image/webp');
    expect(container.querySelector('[role="status"]')?.textContent).toBe(
      locale === 'de'
        ? 'Datei für Fortsetzung gespeichert'
        : 'File retained for continuation',
    );
    expect(container.textContent).not.toContain('undefined');
  },
);

it.each(['de', 'en'] as const)(
  'marks a new upload required and reports busy until upload succeeds (%s)',
  async (locale) => {
    let finish!: () => void;
    const upload = vi.fn<(file: File) => Promise<void>>().mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const control = render({ locale, upload });
    expect(control.required).toBe(true);
    expect(container.querySelector('[role="status"]')).toBeNull();
    const file = new File(['image'], 'photo.webp', { type: 'image/webp' });
    await select(control, file);
    expect(upload).toHaveBeenCalledExactlyOnceWith(file);
    expect(container.querySelector('[role="status"]')?.textContent).toBe(
      locale === 'de' ? 'Datei wird hochgeladen …' : 'Uploading file …',
    );
    expect(control.getAttribute('aria-invalid')).toBe('true');
    expect(container.querySelector('.nb-error')?.textContent).toBe(
      locale === 'de'
        ? 'Bitte warte, bis die Datei hochgeladen wurde.'
        : 'Please wait until the upload finishes.',
    );
    expect(container.textContent).not.toContain('photo.webp');
    await act(async () => finish());
    await act(async () => {
      render({ locale, upload, retained: true, uploadedName: file.name });
    });
    expect(control.required).toBe(false);
    expect(container.querySelector('[role="status"]')?.textContent).toBe(
      file.name + (locale === 'de' ? ' · hochgeladen' : ' · uploaded'),
    );
    expect(container.querySelector('.nb-error')).toBeNull();
    expect(control.hasAttribute('aria-invalid')).toBe(false);
  },
);

it.each(['de', 'en'] as const)(
  'shows upload failure honestly, hides retained success and permits retry (%s)',
  async (locale) => {
    const upload = vi
      .fn<(file: File) => Promise<void>>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(undefined);
    const control = render({
      locale,
      retained: true,
      uploadedName: 'previous.png',
      upload,
    });
    const file = new File(['image'], 'replacement.png', { type: 'image/png' });
    await select(control, file);
    expect(upload).toHaveBeenCalledTimes(1);
    expect(container.querySelector('[role="status"]')).toBeNull();
    expect(container.querySelector('.nb-error')?.textContent).toBe(
      locale === 'de'
        ? 'Die Datei konnte nicht hochgeladen werden. Bitte wähle sie erneut.'
        : 'The file could not be uploaded. Please select it again.',
    );
    expect(control.getAttribute('aria-invalid')).toBe('true');
    await select(control, file);
    render({ locale, retained: true, uploadedName: file.name, upload });
    expect(upload).toHaveBeenCalledTimes(2);
    expect(container.querySelector('.nb-error')).toBeNull();
    expect(container.querySelector('[role="status"]')?.textContent).toContain(
      'replacement.png',
    );
    expect(container.textContent).not.toContain('previous.png');
  },
);

it.each([
  ['empty.png', 'image/png', 0, 'Please choose a file up to 6 MB.'],
  ['large.png', 'image/png', 6_000_001, 'Please choose a file up to 6 MB.'],
  ['document.pdf', 'application/pdf', 10, 'Please choose PNG, JPEG or WebP.'],
] as const)(
  'rejects invalid file %s without calling upload',
  async (name, type, size, message) => {
    const upload = vi.fn<(file: File) => Promise<void>>();
    const control = render({ upload });
    await select(control, new File([new Uint8Array(size)], name, { type }));
    expect(upload).not.toHaveBeenCalled();
    expect(container.querySelector('[role="status"]')).toBeNull();
    expect(container.querySelector('.nb-error')?.textContent).toBe(message);
  },
);

it('accepts the exact 6 MB boundary and ignores cancelled selections', async () => {
  const upload = vi
    .fn<(file: File) => Promise<void>>()
    .mockResolvedValue(undefined);
  const control = render({ upload });
  await select(control);
  expect(upload).not.toHaveBeenCalled();
  const file = new File([new Uint8Array(6_000_000)], 'photo.jpg', {
    type: 'image/jpeg',
  });
  await select(control, file);
  expect(upload).toHaveBeenCalledExactlyOnceWith(file);
  expect(container.querySelector('.nb-error')?.textContent).not.toContain(
    '6 MB',
  );
});

it('retains the configured required label after restoring an upload', () => {
  render({ retained: true });
  expect(container.querySelector('.nb-field > span')?.textContent).toBe(
    'Vehicle photo',
  );
});

it('resets the native file selection so the same file can be retried', async () => {
  const control = render({
    upload: vi.fn().mockRejectedValue(new Error('offline')),
  });
  const setter = vi.spyOn(control, 'value', 'set');
  await select(control, new File(['photo'], 'same.png', { type: 'image/png' }));
  expect(setter).toHaveBeenCalledWith('');
});
