import { PNG } from 'pngjs';

/** PNG only: no SVG scripts, external resources or metadata survive re-encoding. */
export function validateAppearanceIcon(body: Uint8Array, contentType: string) {
  const bytes = Buffer.from(body);
  if (
    contentType !== 'image/png' ||
    bytes.length < 33 ||
    bytes.length > 1_000_000 ||
    !bytes
      .subarray(0, 8)
      .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
    bytes.readUInt32BE(8) !== 13 ||
    bytes.toString('ascii', 12, 16) !== 'IHDR'
  )
    throw new Error('Invalid PNG icon');
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  // Bound allocation before decompression; square assets need no destructive crop.
  if (width !== height || width < 32 || width > 1024)
    throw new Error('Icon must be square, between 32 and 1024 pixels');
  const decoded = PNG.sync.read(bytes, { checkCRC: true });
  return { body: PNG.sync.write(decoded), contentType: 'image/png' };
}
