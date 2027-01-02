// Gemeinsame Demodaten, Formatregeln und Akzent-Ableitung für die Muster (nur Vorgabe, kein Produktcode).
import { deriveAccessibleBrandColors } from '../../../packages/contracts/src/branding.js';

export const demo = {
  event: 'Historischer Bergpreis 2027',
  driver: 'Paul Hagedorn',
  club: 'MSC Bergland e. V.',
  address: 'Bergstraße 12, 09123 Musterstadt',
  email: 'nennung@msc-bergland.example',
  className: 'M4 bis 250',
  startNumber: 169,
  amountCents: 9500,
  timeZone: 'Europe/Berlin',
  start: '2027-06-12T05:00:00Z',
  due: '2027-05-15T12:00:00Z',
  iban: 'DE00 1234 5678 9012 3456 78',
};

export type Variant = {
  key: 'neutral' | 'gruen' | 'orange';
  label: string;
  logo: boolean;
  accent: string;
};
export const variants: Variant[] = [
  { key: 'neutral', label: 'Neutral', logo: false, accent: '#193B30' },
  { key: 'gruen', label: 'Logo, Grün', logo: true, accent: '#1F7A4D' },
  { key: 'orange', label: 'Logo, Orange', logo: true, accent: '#F26B1D' },
];

export const eur = (cents: number) =>
  new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' })
    .format(cents / 100)
    .replace(/ /g, ' ');
export const day = (iso: string, tz = demo.timeZone) =>
  new Intl.DateTimeFormat('de-DE', { dateStyle: 'long', timeZone: tz }).format(
    new Date(iso),
  );
export const time = (iso: string, tz = demo.timeZone) =>
  new Intl.DateTimeFormat('de-DE', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: tz,
  }).format(new Date(iso)) + ' Uhr';
export const esc = (v: string) =>
  v.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const lum = (hex: string) => {
  const [r, g, b] = hex
    .slice(1)
    .match(/../g)!
    .map((p) => {
      const c = parseInt(p, 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: string, b: string) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};
/** Mischt Richtung Weiß, bis der Kontrast zum Hintergrund mindestens 4,5 : 1 beträgt. */
export function liftOnDark(color: string, bg = '#111714') {
  const v = color.slice(1).match(/../g)!.map((p) => parseInt(p, 16));
  for (let t = 0; t <= 100; t += 2) {
    const c =
      '#' +
      v
        .map((x) =>
          Math.round(x + ((255 - x) * t) / 100)
            .toString(16)
            .padStart(2, '0'),
        )
        .join('');
    if (contrast(c, bg) >= 4.5) return c.toUpperCase();
  }
  return '#FFFFFF';
}

/** Akzent mit Kontrast-Fallback: Fläche+Schrift für Knöpfe, Linkfarbe hell/dunkel. */
export function palette(accent: string) {
  const p = deriveAccessibleBrandColors(accent, accent);
  return {
    surface: p.accentSurface,
    onSurface: p.accentForeground,
    link: p.linkColor,
    linkDark: liftOnDark(accent),
    adjusted: p.contrastNotice,
    ratio: contrast(p.accentSurface, p.accentForeground).toFixed(1),
  };
}
