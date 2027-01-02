// Muster-Layout für Mails: ein Anliegen, eine Hauptaktion, „Wie geht es weiter“, Preheader, Dunkelmodus.
import { demo, esc, palette, type Variant } from './lib.js';

export type MailSpec = {
  subject: string;
  preheader: string;
  title: string;
  lead: string;
  code?: string;
  facts?: [string, string][];
  cta?: { label: string; secondary?: boolean };
  steps: string[];
  note?: string;
};

export function renderMail(s: MailSpec, v: Variant) {
  const p = palette(v.accent);
  const logo = v.logo
    ? `<img src="../assets/logo.png" width="40" height="40" alt="" style="display:block;border-radius:10px">`
    : `<span class="mark" style="background:${p.surface};color:${p.onSurface}">${esc(demo.club[0]!)}</span>`;
  const facts = s.facts
    ? `<table role="presentation" width="100%" class="facts" style="margin:24px 0 0">${s.facts
        .map(
          ([k, val]) =>
            `<tr><td class="k">${esc(k)}</td><td class="val">${esc(val)}</td></tr>`,
        )
        .join('')}</table>`
    : '';
  const cta = s.cta
    ? `<p style="margin:28px 0 0"><a class="btn${s.cta.secondary ? ' btn2' : ''}" href="#" style="background:${s.cta.secondary ? 'transparent' : p.surface};color:${s.cta.secondary ? p.link : p.onSurface};border:1px solid ${s.cta.secondary ? 'currentColor' : p.surface}">${esc(s.cta.label)}</a></p>`
    : '';
  return `<!doctype html>
<html lang="de"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark">
<title>${esc(s.subject)}</title>
<style>
:root{color-scheme:light dark}
body{margin:0;background:#f7f7f5;color:#18201c;font:16px/1.5 Inter,'Helvetica Neue',Arial,sans-serif;-webkit-text-size-adjust:100%}
.wrap{max-width:600px;margin:0 auto;padding:32px 16px}
.head{display:flex;align-items:center;gap:12px;padding:0 8px 20px}
.head b{font-size:15px;font-weight:600}
.mark{display:inline-block;width:40px;height:40px;border-radius:10px;text-align:center;line-height:40px;font-weight:600;font-size:18px}
.card{background:#fff;border:1px solid #eaebe8;border-radius:12px;padding:32px}
h1{margin:0 0 12px;font-size:24px;line-height:1.25;font-weight:600;letter-spacing:-.015em}
p{margin:0 0 12px}
.code{margin:24px 0 0;font:600 32px/1.2 'JetBrains Mono',ui-monospace,monospace;letter-spacing:.18em;color:inherit}
.facts{border-collapse:collapse}
.facts td{padding:10px 0;border-top:1px solid #eaebe8;font-size:15px;vertical-align:top}
.facts tr:last-child td{border-bottom:1px solid #eaebe8}
.k{color:#6e7570;width:40%}.val{font-weight:600;text-align:right}
.btn{display:inline-block;padding:12px 22px;border-radius:8px;font-weight:600;font-size:15px;text-decoration:none}
h2{margin:32px 0 8px;font-size:15px;font-weight:600}
ol{margin:0;padding-left:20px;font-size:15px;color:#454d48}li{margin:0 0 6px}
.note{margin-top:20px;font-size:14px;color:#6e7570}
.foot{padding:20px 8px 0;font-size:13px;line-height:1.5;color:#6e7570}
.foot a{color:#6e7570}
.pre{display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:transparent}
a.lnk{color:${p.link}}
@media (prefers-color-scheme:dark){
body{background:#0c100e;color:#eef0ed}
.card{background:#111714;border-color:#232a26}
.facts{border-collapse:collapse}
.facts td{border-color:#232a26}.k,.note,.foot,.foot a{color:#9aa39d}
ol{color:#c9cfca}
.btn2{color:${p.linkDark}!important}
.btn:not(.btn2){background:${p.linkDark}!important;color:#111714!important;border-color:${p.linkDark}!important}
}
</style></head><body>
<div class="pre">${esc(s.preheader)}&#8199;&zwnj;&#8199;&zwnj;&#8199;&zwnj;&#8199;&zwnj;</div>
<div class="wrap">
<div class="head">${logo}<b>${esc(demo.club)}</b></div>
<div class="card">
<h1>${esc(s.title)}</h1>
<p>${esc(s.lead)}</p>
${s.code ? `<p class="code">${esc(s.code)}</p>` : ''}${facts}${cta}
<h2>Wie geht es weiter?</h2>
<ol>${s.steps.map((t) => `<li>${esc(t)}</li>`).join('')}</ol>
${s.note ? `<p class="note">${esc(s.note)}</p>` : ''}
</div>
<div class="foot">${esc(demo.club)} · ${esc(demo.address)}<br>
<a href="#">Impressum</a> · <a href="#">Datenschutz</a> · Versendet über NENNBOX</div>
</div></body></html>`;
}
