import { deriveAccessibleBrandColors } from '@nennbox/contracts';
/** Shared, dependency-free mail presentation. Templates supply trusted HTML fragments;
 * all dynamic copy is escaped before it reaches this boundary. No I/O or edition state. */
export interface MailBranding {
  name?: string;
  color?: string;
  logoUrl?: string;
  logoObjectId?: string;
  contactEmail?: string;
  address?: string;
  imprintUrl?: string;
  privacyUrl?: string;
}
export function escapeMailHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ]!,
  );
}
function safeUrl(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return ['https:', 'http:', 'mailto:', 'cid:'].includes(url.protocol)
      ? escapeMailHtml(value)
      : undefined;
  } catch {
    return undefined;
  }
}
const table = 'role="presentation" cellpadding="0" cellspacing="0" border="0"';
function button(url: string, label: string, color: string): string {
  // A table cell and MSO padding keep the action usable in Word-based Outlook.
  return `<table ${table} style="margin:20px 0 14px"><tr><td bgcolor="${color}" style="background-color:${color};border-radius:4px;mso-padding-alt:14px 22px"><a href="${url}" style="display:inline-block;padding:14px 22px;mso-padding-alt:0;font:700 16px Arial,Helvetica,sans-serif;color:#ffffff;text-decoration:none;border:1px solid ${color};border-radius:4px"><!--[if mso]><i style="mso-font-width:150%;mso-text-raise:21pt" hidden>&emsp;</i><![endif]--><span style="mso-text-raise:10pt">${label}</span><!--[if mso]><i style="mso-font-width:150%" hidden>&emsp;&#8203;</i><![endif]--></a></td></tr></table>`;
}
export function renderMailLayout(input: {
  subject: string;
  text: string;
  html: string;
  locale?: import('@nennbox/contracts').ParticipantLocale;
  branding?: MailBranding;
  facts?: ReadonlyArray<readonly [string, string]>;
  notice?: string;
}): { subject: string; text: string; html: string } {
  const b = input.branding ?? {};
  const name = b.name || 'NENNBOX';
  const color = /^#[0-9a-f]{6}$/i.test(b.color ?? '') ? b.color! : '#193B30';
  const palette = deriveAccessibleBrandColors(color, color);
  const en = input.locale === 'en';
  const subject = input.subject.replace(/[\r\n\u2028\u2029]+/g, ' ').trim();
  const facts = (input.facts ?? []).filter(([, value]) => value);
  const links = [
    [en ? 'Legal notice' : 'Impressum', b.imprintUrl],
    [en ? 'Privacy' : 'Datenschutz', b.privacyUrl],
  ].flatMap(([label, url]) =>
    safeUrl(url)
      ? [`<a href="${safeUrl(url)}" style="color:#65736b">${label}</a>`]
      : [],
  );
  const footer = [name, b.address, b.contactEmail]
    .filter(Boolean)
    .map((v) => escapeMailHtml(v!))
    .join('<br>');
  let first = true;
  const content = (
    input.html || escapeMailHtml(input.text).replace(/\r?\n/g, '<br>')
  )
    .replace(
      /<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi,
      (_all, url: string, label: string) => {
        // Values in href were already entity-escaped during template rendering.
        const decoded = url
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&quot;/g, '"')
          .replace(/&#39;/g, "'")
          .replace(/&amp;/g, '&');
        const href = safeUrl(decoded);
        if (!href) return label;
        if (first && !label.startsWith('http')) {
          first = false;
          return (
            '<!--nennbox-primary-action-->' +
            button(href, label, palette.linkColor)
          );
        }
        return `<a href="${href}" class="mail-link" style="color:${palette.linkColor};text-decoration:underline;overflow-wrap:anywhere;word-break:break-word">${label}</a>`;
      },
    )
    .replace(/<p\b([^>]*)>/gi, (_tag, attributes: string) => {
      const styled = /\bstyle\s*=/i.test(attributes)
        ? attributes.replace(
            /\bstyle=(['"])(.*?)\1/i,
            (_style, quote: string, value: string) =>
              `style=${quote}margin:0 0 16px;${value}${quote}`,
          )
        : attributes + ' style="margin:0 0 16px"';
      return `<div${styled}>`;
    })
    .replace(/<\/p\s*>/gi, '</div>');
  const factHtml = facts.length
    ? `<table ${table} width="100%" bgcolor="#f4f5f2" style="width:100%;color:#17251c;background-color:#f4f5f2;table-layout:fixed;margin:20px 0;border-radius:4px">${facts.map(([label, value]) => `<tr><td width="35%" style="width:35%;padding:10px 12px;color:#65736b;font-size:13px;word-break:normal;border-bottom:1px solid #e8ebe6">${escapeMailHtml(label)}</td><td width="65%" align="right" style="width:65%;padding:10px 12px;font-size:14px;font-weight:bold;border-bottom:1px solid #e8ebe6">${escapeMailHtml(value)}</td></tr>`).join('')}</table>`
    : '';
  const notice = input.notice
    ? `<table ${table} width="100%" bgcolor="#fbf3e5" style="margin:18px 0;background-color:#fbf3e5"><tr><td style="padding:14px;color:#82551c;font-size:14px">${escapeMailHtml(input.notice)}</td></tr></table>`
    : '';
  const actionMarker = '<!--nennbox-primary-action-->';
  const body = content.includes(actionMarker)
    ? content.replace(actionMarker, factHtml + notice)
    : content + factHtml + notice;
  const logo = safeUrl(b.logoUrl);
  const html = `<!doctype html><html lang="${en ? 'en' : 'de'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${escapeMailHtml(subject)}</title><style>@media(prefers-color-scheme:dark){body,.mail-outer{background:#101a15!important}.mail-card{background:#18241d!important;color:#f1f3ed!important}.mail-footer,.mail-footer a{color:#bac5bc!important}.mail-link{color:#97cbb1!important}}@media(max-width:600px){.mail-content{padding:24px 20px!important}}</style></head><body style="margin:0;padding:0;background-color:#edf0e9;color:#17251c;font-family:Arial,Helvetica,sans-serif"><table ${table} class="mail-outer" width="100%" bgcolor="#edf0e9" style="width:100%;background-color:#edf0e9"><tr><td align="center" style="padding:24px 8px"><!--[if mso]><table ${table} width="600"><tr><td><![endif]--><table ${table} data-mail-layout class="mail-card" width="100%" bgcolor="#ffffff" style="width:100%;max-width:600px;background-color:#ffffff;color:#17251c;table-layout:fixed;border-radius:6px;border-collapse:separate"><tr><td height="6" bgcolor="${color}" style="height:6px;background-color:${color};font-size:0;line-height:0">&nbsp;</td></tr><tr><td class="mail-content" style="padding:28px 32px;font-size:16px;line-height:1.6;overflow-wrap:anywhere;word-break:break-word"><div style="margin-bottom:26px;font-size:15px;font-weight:bold">${logo ? `<img src="${logo}" width="28" height="28" alt="" style="display:inline-block;vertical-align:middle;border:0;margin-right:8px;background:#ffffff">` : name === 'NENNBOX' ? '<span style="display:inline-block;background:#193B30;color:#ffffff;width:24px;text-align:center;border-radius:4px;margin-right:8px">N</span>' : ''}${escapeMailHtml(name)}</div><h1 style="margin:0 0 16px;font:700 24px/1.3 Arial,Helvetica,sans-serif">${escapeMailHtml(subject)}</h1>${body}</td></tr><tr><td class="mail-footer" style="padding:22px 32px;border-top:1px solid #e8ebe6;color:#65736b;font:12px/1.7 Arial,Helvetica,sans-serif;overflow-wrap:anywhere">${footer}<br>${links.join(' · ')}<div style="margin-top:10px;font-size:11px">${en ? 'Sent with NENNBOX' : 'Gesendet mit NENNBOX'}</div></td></tr></table><!--[if mso]></td></tr></table><![endif]--></td></tr></table></body></html>`;
  // Keep established text copy; legacy HTML-only overrides still need their URLs in text.
  const fallbackText = input.html
    .replace(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, '$2 ($1)')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
  const legalTextLinks = [
    [en ? 'Legal notice' : 'Impressum', b.imprintUrl],
    [en ? 'Privacy' : 'Datenschutz', b.privacyUrl],
  ].filter(([, url]) => Boolean(safeUrl(url)));
  const text = [
    input.text.trim() || fallbackText || subject,
    ...legalTextLinks.map(([label, url]) => label + ': ' + url),
  ].join('\n\n');
  return { subject, html, text };
}
