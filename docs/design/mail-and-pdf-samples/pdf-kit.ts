// PDF-Raster: A4, Rand 20 mm, Inhaltsbreite 170 mm, Grundlinie 6 mm. Schrift: Text 10 pt / Titel 20 pt.
import { readFile } from 'node:fs/promises';
import { rgb, type PDFFont, type PDFImage, type PDFPage, type PDFDocument } from 'pdf-lib';
import { printDocument, mm, wrapText } from '../../../packages/artifacts/src/print-layout.js';
import { demo, palette, type Variant } from './lib.js';

export const M = mm(20), W = mm(170), PH = mm(297), PW = mm(210);
export const T = 20, B = 10, S = 8; // Titel, Text, Kleingedrucktes (Fuß)
const hex = (h: string) => rgb(...([1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number]));
export const ink = hex('#18201C'), muted = hex('#6E7570'), line = hex('#DCDEDA');

export type Doc = Awaited<ReturnType<typeof newDoc>>;
export async function newDoc(v: Variant, title: string) {
  const { document, regular, bold } = await printDocument();
  const logo = v.logo ? await document.embedPng(await readFile(new URL('./assets/logo.png', import.meta.url))) : null;
  const p = palette(v.accent);
  return { document, regular, bold, logo, accent: hex(p.surface), title, cur: null as PDFPage | null, y: 0 };
}

export function page(d: Doc, label: string) {
  const pg = d.document.addPage([PW, PH]);
  d.cur = pg;
  const top = PH - M;
  if (d.logo) pg.drawImage(d.logo as PDFImage, { x: M, y: top - mm(10), width: mm(10), height: mm(10) });
  const tx = d.logo ? M + mm(13) : M;
  pg.drawText(demo.club, { x: tx, y: top - mm(4.5), size: B, font: d.bold, color: ink });
  pg.drawText(demo.address, { x: tx, y: top - mm(9), size: S, font: d.regular, color: muted });
  const lw = d.regular.widthOfTextAtSize(label, B);
  pg.drawText(label, { x: M + W - lw, y: top - mm(4.5), size: B, font: d.regular, color: muted });
  pg.drawRectangle({ x: M, y: top - mm(14), width: W, height: 1.5, color: d.accent });
  d.y = top - mm(26);
  return pg;
}
export function text(d: Doc, s: string, o: { x?: number; w?: number; size?: number; bold?: boolean; color?: ReturnType<typeof rgb>; gap?: number } = {}) {
  const size = o.size ?? B, font = o.bold ? d.bold : d.regular;
  for (const l of wrapText(s, font, size, o.w ?? W)) {
    d.cur!.drawText(l, { x: o.x ?? M, y: d.y, size, font, color: o.color ?? ink });
    d.y -= mm(6);
  }
  d.y -= o.gap ?? 0;
}
export type Col = { x: number; w: number; right?: boolean };
export function row(d: Doc, cells: string[], cols: Col[], o: { head?: boolean; strong?: boolean } = {}) {
  const f: PDFFont = o.head || o.strong ? d.bold : d.regular;
  cells.forEach((c, i) => {
    const col = cols[i]!;
    const w = f.widthOfTextAtSize(c, B);
    d.cur!.drawText(c, { x: M + col.x + (col.right ? col.w - w : 0), y: d.y, size: B, font: f, color: o.head ? muted : ink });
  });
  d.cur!.drawLine({ start: { x: M, y: d.y - mm(2.5) }, end: { x: M + W, y: d.y - mm(2.5) }, thickness: 0.5, color: line });
  d.y -= mm(8);
}
export function footers(d: Doc) {
  const pages = d.document.getPages();
  pages.forEach((pg, i) => {
    pg.drawLine({ start: { x: M, y: mm(18) }, end: { x: M + W, y: mm(18) }, thickness: 0.5, color: line });
    pg.drawText(`${demo.club} · ${demo.address} · ${demo.email}`, { x: M, y: mm(12), size: S, font: d.regular, color: muted });
    const n = `Seite ${i + 1} von ${pages.length}`;
    pg.drawText(n, { x: M + W - d.regular.widthOfTextAtSize(n, S), y: mm(12), size: S, font: d.regular, color: muted });
  });
}
export { mm };
