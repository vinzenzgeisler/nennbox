export interface AuthenticationResult {
  method: string;
  result: string;
  properties: Map<string, string>;
}
export interface AuthenticationResults {
  authservId: string;
  results: AuthenticationResult[];
}

/** Replaces RFC 5322 comments (nested, quoted-pair aware, outside quoted strings) with a space. */
function stripComments(value: string): string {
  let out = '';
  let depth = 0;
  let quoted = false;
  for (let i = 0; i < value.length; i += 1) {
    const char = value[i]!;
    if (char === '\\' && (quoted || depth > 0)) {
      if (depth === 0) out += char + (value[i + 1] ?? '');
      i += 1;
    } else if (quoted) {
      if (char === '"') quoted = false;
      out += char;
    } else if (depth > 0) {
      if (char === '(') depth += 1;
      else if (char === ')') {
        depth -= 1;
        if (depth === 0) out += ' ';
      }
    } else if (char === '(') depth = 1;
    else {
      if (char === '"') quoted = true;
      out += char;
    }
  }
  // An unterminated comment or quoted string makes the whole header untrustworthy.
  if (depth > 0 || quoted) throw new Error('malformed-authentication-results');
  return out;
}

/** Splits on a separator that is neither inside a quoted string nor escaped. */
function split(value: string, separator: RegExp): string[] {
  const parts: string[] = [];
  let current = '';
  let quoted = false;
  for (let i = 0; i < value.length; i += 1) {
    const char = value[i]!;
    if (char === '\\' && quoted) {
      current += char + (value[i + 1] ?? '');
      i += 1;
    } else if (char === '"') {
      quoted = !quoted;
      current += char;
    } else if (!quoted && separator.test(char)) {
      parts.push(current);
      current = '';
    } else current += char;
  }
  parts.push(current);
  return parts;
}

function unquote(value: string): string {
  return value.startsWith('"') && value.endsWith('"') && value.length >= 2
    ? value.slice(1, -1).replace(/\\(.)/g, '$1')
    : value;
}

/** RFC 8601 section 2.2: authserv-id [version] *( ";" resinfo ). Unparseable input yields null. */
export function parseAuthenticationResults(
  field: string,
): AuthenticationResults | null {
  let text: string;
  try {
    text = stripComments(field.replace(/\r?\n[ \t]+/g, ' '));
  } catch {
    return null;
  }
  const [head = '', ...resinfos] = split(text, /;/);
  const [id, version, ...rest] = split(head.trim(), /\s/).filter(Boolean);
  if (!id || rest.length || (version !== undefined && !/^\d+$/.test(version)))
    return null;
  const results: AuthenticationResult[] = [];
  for (const info of resinfos) {
    const tokens = split(info.trim(), /\s/).filter(Boolean);
    if (!tokens.length || (tokens.length === 1 && tokens[0] === 'none'))
      continue;
    const first = /^([a-z0-9-]+)(?:\/\d+)?=([a-z]+)$/i.exec(tokens[0]!);
    if (!first) continue;
    const properties = new Map<string, string>();
    for (const token of tokens.slice(1)) {
      const property = /^([a-z0-9-]+\.[a-z0-9-]+)=(.*)$/is.exec(token);
      if (property)
        properties.set(property[1]!.toLowerCase(), unquote(property[2]!));
    }
    results.push({
      method: first[1]!.toLowerCase(),
      result: first[2]!.toLowerCase(),
      properties,
    });
  }
  return { authservId: unquote(id).toLowerCase(), results };
}

/**
 * Only the (single, topmost) Authentication-Results header carrying the configured authserv-id
 * counts; the DMARC verdict comes solely from that header's own resinfo. Anything else is unverified.
 */
export function trustedDmarcPass(
  fields: readonly string[],
  authservId: string | undefined,
  sender: string,
): boolean {
  if (!authservId) return false;
  const domain = sender.split('@')[1]?.toLowerCase();
  if (!domain) return false;
  const own: AuthenticationResults[] = [];
  for (const field of fields) {
    const parsed = parseAuthenticationResults(field);
    if (!parsed) {
      // Fail closed if an unparseable header mentions our server; otherwise it is foreign.
      if (field.toLowerCase().includes(authservId.toLowerCase())) return false;
      continue;
    }
    if (parsed.authservId === authservId.toLowerCase()) own.push(parsed);
  }
  // The receiving server adds exactly one header on top; a second claim to its id is a
  // forgery the provider did not strip, so nothing is trusted (fail closed, mail is parked).
  if (own.length !== 1) return false;
  const dmarc = own[0]!.results.filter((r) => r.method === 'dmarc');
  if (dmarc.length !== 1 || dmarc[0]!.result !== 'pass') return false;
  const from = dmarc[0]!.properties.get('header.from')?.toLowerCase();
  return from?.split('@').pop() === domain;
}
