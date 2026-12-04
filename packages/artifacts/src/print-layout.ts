import { readFile } from 'node:fs/promises';
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import QRCode from 'qrcode';

export const mm = (value: number) => (value * 72) / 25.4;
export const black = rgb(0, 0, 0);

export async function printDocument() {
  const document = await PDFDocument.create();
  document.registerFontkit(fontkit);
  const fonts = await Promise.all(
    ['DejaVuSans', 'DejaVuSans-Bold'].map(async (name) =>
      document.embedFont(
        await readFile(new URL('../fonts/' + name + '.ttf', import.meta.url)),
        { subset: true },
      ),
    ),
  );
  const regular = fonts[0]!;
  const bold = fonts[1]!;
  document.setCreator('NENNBOX');
  document.setProducer('NENNBOX');
  return { document, regular, bold };
}

const measuredWords = new WeakMap<PDFFont, Map<string, number>>();
/** Wrap measured words; cache unscaled glyph widths for repeated participant contracts. */
export function wrapText(
  value: string,
  font: PDFFont,
  size: number,
  width: number,
): string[] {
  let cache = measuredWords.get(font);
  if (!cache) {
    cache = new Map();
    measuredWords.set(font, cache);
  }
  const measure = (word: string) => {
    let unitWidth = cache.get(word);
    if (unitWidth === undefined) {
      unitWidth = font.widthOfTextAtSize(word, 1);
      cache.set(word, unitWidth);
    }
    return unitWidth * size;
  };
  const space = measure(' ');
  const lines: string[] = [];
  for (const paragraph of value.replace(/\r\n?/g, '\n').split('\n')) {
    let line = '';
    let used = 0;
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const wordWidth = measure(word);
      if (line && used + space + wordWidth > width) {
        lines.push(line);
        line = '';
        used = 0;
      }
      if (wordWidth <= width) {
        if (line) {
          line += ' ';
          used += space;
        }
        line += word;
        used += wordWidth;
      } else {
        for (const char of word) {
          const charWidth = measure(char);
          if (used + charWidth > width) {
            lines.push(line);
            line = '';
            used = 0;
          }
          line += char;
          used += charWidth;
        }
      }
    }
    lines.push(line);
  }
  return lines;
}

export function text(
  page: PDFPage,
  font: PDFFont,
  value: string,
  x: number,
  y: number,
  size = 9.5,
) {
  page.drawText(value, { x, y, size, font, color: black });
}

export function fittedText(
  page: PDFPage,
  font: PDFFont,
  value: string,
  x: number,
  y: number,
  width: number,
  size = 9.5,
  minimum = 8,
) {
  while (font.widthOfTextAtSize(value, size) > width && size > minimum)
    size -= 0.25;
  if (font.widthOfTextAtSize(value, size) > width)
    throw new Error('Print document field is too long: ' + value);
  text(page, font, value, x, y, size);
}

export function rule(
  page: PDFPage,
  x: number,
  y: number,
  width: number,
  thickness = 0.75,
) {
  page.drawLine({
    start: { x, y },
    end: { x: x + width, y },
    thickness,
    color: black,
  });
}

export async function entryQr(document: PDFDocument, url: string) {
  const parsed = new URL(url);
  if (!['https:', 'http:'].includes(parsed.protocol))
    throw new Error('Entry QR must be an HTTP(S) URL');
  return document.embedPng(
    await QRCode.toBuffer(url, {
      type: 'png',
      errorCorrectionLevel: 'M',
      margin: 4,
      scale: 6,
    }),
  );
}
