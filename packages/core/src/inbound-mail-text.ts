/** Untrusted mail text must never reach persistence with bytes Postgres or mail headers reject. */
const isControl = (code: number) => code < 0x20 || code === 0x7f;

/** True if the value contains NUL or any other C0 control character or DEL. */
export function hasControlCharacter(value: string): boolean {
  for (let i = 0; i < value.length; i += 1)
    if (isControl(value.charCodeAt(i))) return true;
  return false;
}

/** Removes control characters; the listed characters are kept. */
function dropControls(value: string, keep: string): string {
  let out = '';
  for (const char of value)
    if (!isControl(char.codePointAt(0)!) || keep.includes(char)) out += char;
  return out;
}

/** Body text: keeps tab and newline, drops NUL and all other C0 controls and DEL. */
export function sanitizeInboundText(value: string): string {
  return dropControls(value.replace(/\r\n?/g, '\n'), '\t\n')
    .replace(/[\u2028\u2029]/g, '\n')
    .normalize('NFC');
}

/** Header values (subject, display data): single line; line breaks become spaces, other controls vanish. */
export function sanitizeInboundHeader(value: string, maxChars: number): string {
  return dropControls(value.replace(/[\t\r\n\u2028\u2029]+/g, ' '), '')
    .replace(/ {2,}/g, ' ')
    .trim()
    .normalize('NFC')
    .slice(0, maxChars);
}

const englishAttribution = /^\s*On\s.{1,300}\swrote:\s*$/i;
const germanAttribution = /^\s*Am\s.{1,300}\sschrieb\b.{0,200}:\s*$/i;
const separator =
  /^\s*-{5,}\s*(Original Message|Ursprüngliche Nachricht|Originalnachricht)\s*-{5,}\s*$/i;

/** Gmail/Thunderbird wrap long attribution lines onto the next line. */
function attributionAt(lines: string[], index: number): boolean {
  const line = lines[index]!;
  if (englishAttribution.test(line) || germanAttribution.test(line))
    return true;
  const next = lines[index + 1];
  const joined = next === undefined ? '' : line + ' ' + next.trim();
  return (
    /^\s*(On|Am)\s/i.test(line) &&
    !/[:.]\s*$/.test(line) &&
    (englishAttribution.test(joined) || germanAttribution.test(joined))
  );
}

/** Outlook-style header block: From/Von + Sent/Gesendet + Subject/Betreff. */
function headerBlockAt(lines: string[], index: number): boolean {
  if (!/^\s*(From|Von):\s/i.test(lines[index]!)) return false;
  const block = lines.slice(index + 1, index + 7);
  return (
    block.some((l) => /^\s*(Sent|Gesendet|Date|Datum):\s/i.test(l)) &&
    block.some((l) => /^\s*(Subject|Betreff):\s/i.test(l))
  );
}

const quoted = (line: string) => /^\s*>/.test(line);

/**
 * Removes only what is provably a quoted original: a signature delimiter tail, a quote
 * block that follows an attribution line, an Outlook-style header block, or a final
 * quote block. Bottom-posted and inline answers stay intact; when nothing would be left,
 * the complete sanitized text is kept.
 */
export function stripInboundReply(text: string): string {
  const full = sanitizeInboundText(text).trim();
  let lines = full.split('\n');
  const signature = lines.findIndex((line) => /^-- $/.test(line));
  if (signature >= 0) lines = lines.slice(0, signature);
  const cut = lines.findIndex(
    (line, index) =>
      separator.test(line) ||
      headerBlockAt(lines, index) ||
      (attributionAt(lines, index) && trailingQuote(lines, index)),
  );
  let kept = cut < 0 ? lines : lines.slice(0, cut);
  if (cut < 0) {
    let end = kept.length;
    while (end > 0 && !kept[end - 1]!.trim()) end -= 1;
    let start = end;
    while (start > 0 && (quoted(kept[start - 1]!) || !kept[start - 1]!.trim()))
      start -= 1;
    if (start < end && kept.slice(0, start).some((line) => line.trim()))
      kept = kept.slice(0, start);
  }
  return kept.join('\n').trim() || full;
}

/** Everything after the attribution is quoted original, not an answer written below it. */
function trailingQuote(lines: string[], attribution: number): boolean {
  const rest = lines.slice(attribution + 1).filter((line) => line.trim());
  // The wrapped second attribution line is not content.
  const body =
    rest.length &&
    /wrote:\s*$|schrieb\b.*:\s*$/i.test(rest[0]!) &&
    !quoted(rest[0]!)
      ? rest.slice(1)
      : rest;
  return body.every(quoted) || !body.some(quoted);
}
