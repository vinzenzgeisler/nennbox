import { describe, expect, it } from 'vitest';
import { PNG } from 'pngjs';
import { validateRegistrationImage } from './registration-assets.js';

const png = (width = 192, height = width) =>
  PNG.sync.write(new PNG({ width, height }));
describe('appearance icon validation', () => {
  it('decodes and re-encodes a square PNG', () => {
    const image = validateRegistrationImage('icon', png(), 'image/png');
    expect(image.contentType).toBe('image/png');
    expect(PNG.sync.read(Buffer.from(image.body)).width).toBe(192);
  });
  it.each([
    [192, 96],
    [16, 16],
    [1025, 1025],
  ])('rejects unsuitable dimensions %i × %i', (width, height) => {
    expect(() =>
      validateRegistrationImage('icon', png(width, height), 'image/png'),
    ).toThrow();
  });
  it.each(['image/svg+xml', 'image/jpeg', 'text/html'])(
    'rejects non-PNG content type %s',
    (type) => {
      expect(() => validateRegistrationImage('icon', png(), type)).toThrow();
    },
  );
  it('rejects forged, truncated, corrupt and oversized PNGs', () => {
    const corrupt = png();
    corrupt[29] = corrupt[29]! ^ 255;
    for (const body of [
      Buffer.from('<script/>'),
      png().subarray(0, 40),
      corrupt,
      Buffer.alloc(1_000_001),
    ])
      expect(() =>
        validateRegistrationImage('icon', body, 'image/png'),
      ).toThrow();
  });
  it('rejects appended executable payloads', () => {
    expect(() =>
      validateRegistrationImage(
        'icon',
        Buffer.concat([png(), Buffer.from('<script>secret</script>')]),
        'image/png',
      ),
    ).toThrow();
  });
});
