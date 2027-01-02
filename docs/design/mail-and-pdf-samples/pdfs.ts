import { day, demo, eur, time } from './lib.js';
import { B, T, W, footers, mm, page, row, text, type Col, type Doc, ink, muted } from './pdf-kit.js';

const kv: Col[] = [{ x: 0, w: mm(55) }, { x: mm(55), w: mm(115) }];

function title(d: Doc, t: string, sub: string) {
  text(d, t, { size: T, bold: true, gap: mm(1) });
  text(d, sub, { color: muted, gap: mm(6) });
}
function facts(d: Doc, rows: [string, string][]) {
  for (const [k, v] of rows) row(d, [k, v], kv, { strong: false });
  d.y -= mm(4);
}
function steps(d: Doc, items: string[]) {
  text(d, 'Wie geht es weiter?', { bold: true, gap: mm(1) });
  items.forEach((s, i) => text(d, `${i + 1}.  ${s}`, { w: W - mm(6), x: 0 + mm(20) }));
}

export async function entryConfirmation(d: Doc) {
  page(d, 'Nennbestätigung');
  title(d, 'Nennbestätigung', `${demo.event} · ${day(demo.start)}`);
  text(d, 'Startnummer', { color: muted });
  text(d, String(demo.startNumber), { size: 48, bold: true, gap: mm(6) });
  facts(d, [
    ['Fahrer', demo.driver],
    ['Klasse', demo.className],
    ['Veranstaltung', demo.event],
    ['Datum', day(demo.start)],
    ['Einlass', time(demo.start)],
    ['Nenngeld', `${eur(demo.amountCents)} · offen bis ${day(demo.due)}`],
  ]);
  steps(d, [
    'Überweise das Nenngeld bis zum Fälligkeitstag.',
    'Bring Lizenz, Fahrzeugpapiere und diese Bestätigung zur Papierabnahme mit.',
    'Die Startnummer bringst du gut sichtbar am Fahrzeug an.',
  ]);
}

export async function receipt(d: Doc) {
  page(d, 'Zahlungsbeleg');
  title(d, 'Zahlungsbeleg', `Beleg B-2027-0169 · ${day('2027-05-03T09:14:00Z')}`);
  const c: Col[] = [{ x: 0, w: mm(110) }, { x: mm(110), w: mm(20), right: true }, { x: mm(135), w: mm(35), right: true }];
  row(d, ['Position', 'Menge', 'Betrag'], c, { head: true });
  row(d, [`Nenngeld ${demo.event}, Klasse ${demo.className}`, '1', eur(demo.amountCents)], c);
  d.y -= mm(2);
  row(d, ['Bezahlt gesamt', '', eur(demo.amountCents)], c, { strong: true });
  d.y -= mm(8);
  facts(d, [
    ['Zahler', demo.driver],
    ['Zahlungsart', 'Überweisung'],
    ['Eingang', `${day('2027-05-03T09:14:00Z')}, ${time('2027-05-03T09:14:00Z')}`],
    ['Startnummer', String(demo.startNumber)],
  ]);
  text(d, 'Vielen Dank. Dieser Beleg bestätigt den Eingang deines Nenngelds.', { color: ink });
}

export async function cashReport(d: Doc) {
  const c: Col[] = [{ x: 0, w: mm(30) }, { x: mm(30), w: mm(60) }, { x: mm(92), w: mm(40) }, { x: mm(135), w: mm(35), right: true }];
  const names = ['Paul Hagedorn', 'Anna Weber', 'Jonas Kraus', 'Mira Lange', 'Tom Becker', 'Lena Vogel'];
  const items = Array.from({ length: 26 }, (_, i) => [String(100 + i * 3), names[i % 6]!, i % 4 ? 'Bar' : 'Karte', 9500 + (i % 3) * 1000] as const);
  const total = items.reduce((s, r) => s + r[3], 0);
  const start = () => { page(d, 'Kassenabschluss'); row(d, ['Startnr.', 'Fahrer', 'Zahlart', 'Betrag'], c, { head: true }); };
  page(d, 'Kassenabschluss');
  title(d, 'Kassenabschluss', `Nennbüro · ${day(demo.start)}, ${time('2027-06-12T05:30:00Z')} bis ${time('2027-06-12T13:45:00Z')}`);
  facts(d, [
    ['Einnahmen gesamt', `${eur(total)} (${items.length} Buchungen)`],
    ['Davon bar', eur(items.filter((r) => r[2] === 'Bar').reduce((s, r) => s + r[3], 0))],
    ['Kassiert von', 'Anna Weber'],
    ['Differenz', eur(0)],
  ]);
  row(d, ['Startnr.', 'Fahrer', 'Zahlart', 'Betrag'], c, { head: true });
  for (const r of items) {
    if (d.y < mm(35)) start();
    row(d, [r[0], r[1], r[2], eur(r[3])], c);
  }
  void B;
}
export { footers };
