import { request as httpsRequest } from 'node:https';
import { connect as tlsConnect } from 'node:tls';
import { Resolver } from 'node:dns/promises';

export interface DomainResolver {
  resolve4(host: string): Promise<string[]>;
  resolve6(host: string): Promise<string[]>;
}

export interface CertificateInfo {
  /** True when a public certificate authority vouches for the name and it is current. */
  trusted: boolean;
  issuer: string | null;
  validTo: string | null;
  /** Machine-readable reason when `trusted` is false and a certificate was presented. */
  reason: string | null;
}

export interface DomainProbe {
  /** Identity of the API process answering at the domain, or why none answered. */
  instance(
    host: string,
    connectTo: string,
  ): Promise<
    | { kind: 'answered'; instanceId: string | null }
    | { kind: 'unreachable'; reason: string }
  >;
  certificate(
    host: string,
    connectTo: string,
  ): Promise<CertificateInfo | { error: string }>;
}

export type DomainStatus = {
  domain: string | null;
  canonicalBaseUrl: string | null;
  /** The address in CANONICAL_BASE_URL belongs to the configured domain. */
  canonicalMatches: boolean;
  dns: {
    status: 'resolved' | 'unresolved' | 'skipped';
    a: string[];
    aaaa: string[];
  };
  /** Configured public addresses of this server, when the operator told us. */
  serverAddresses: string[];
  /** Whether the A/AAAA records lead to this very installation. */
  pointsHere: 'yes' | 'no' | 'unknown';
  /** Which resolved address matches the operator-supplied server address, if any. */
  addressMatch: 'yes' | 'no' | 'unknown';
  reachability: {
    status: 'ok' | 'other_server' | 'unreachable' | 'skipped';
    reason?: string;
  };
  certificate:
    | { status: 'valid'; issuer: string | null; validTo: string | null }
    | {
        status: 'untrusted';
        issuer: string | null;
        validTo: string | null;
        reason: string | null;
      }
    | { status: 'missing'; reason: string }
    | { status: 'skipped' };
  local: boolean;
};

const isLocalName = (host: string) =>
  host === 'localhost' ||
  host.endsWith('.localhost') ||
  /^\d+\.\d+\.\d+\.\d+$/.test(host) ||
  host.includes(':');

const dns = new Resolver({ timeout: 2000, tries: 1 });
export const nodeResolver: DomainResolver = {
  resolve4: (host) => dns.resolve4(host),
  resolve6: (host) => dns.resolve6(host),
};

async function settle(task: Promise<string[]>): Promise<string[]> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      task,
      new Promise<string[]>((resolve) => {
        timer = setTimeout(() => resolve([]), 3000);
      }),
    ]);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export const nodeProbe: DomainProbe = {
  instance: (host, connectTo) =>
    new Promise((resolve) => {
      const req = httpsRequest(
        {
          host: connectTo,
          port: 443,
          path: '/health/instance',
          servername: host,
          headers: { host },
          // The certificate is judged separately; here only the identity matters.
          rejectUnauthorized: false,
          timeout: 5000,
          signal: AbortSignal.timeout(8000),
        },
        (response) => {
          let body = '';
          let bytes = 0;
          response.setEncoding('utf8');
          response.on('data', (chunk: string) => {
            bytes += Buffer.byteLength(chunk);
            if (bytes > 2048) {
              resolve({ kind: 'unreachable', reason: 'response_too_large' });
              response.destroy();
              req.destroy();
              return;
            }
            body += chunk;
          });
          response.on('error', () =>
            resolve({ kind: 'unreachable', reason: 'response_error' }),
          );
          response.on('end', () => {
            try {
              const parsed = JSON.parse(body) as { instanceId?: unknown };
              resolve({
                kind: 'answered',
                instanceId:
                  typeof parsed.instanceId === 'string'
                    ? parsed.instanceId
                    : null,
              });
            } catch {
              resolve({ kind: 'answered', instanceId: null });
            }
          });
        },
      );
      req.on('timeout', () => {
        req.destroy();
        resolve({ kind: 'unreachable', reason: 'timeout' });
      });
      req.on('error', (error: NodeJS.ErrnoException) =>
        resolve({
          kind: 'unreachable',
          reason:
            error.code === 'ABORT_ERR' ? 'timeout' : (error.code ?? 'error'),
        }),
      );
      req.end();
    }),
  certificate: (host, connectTo) =>
    new Promise((resolve) => {
      const socket = tlsConnect(
        {
          host: connectTo,
          port: 443,
          servername: host,
          rejectUnauthorized: false,
          timeout: 5000,
        },
        () => {
          const cert = socket.getPeerCertificate();
          const info: CertificateInfo = {
            trusted: socket.authorized,
            issuer: [cert?.issuer?.O ?? cert?.issuer?.CN].flat()[0] ?? null,
            validTo: cert?.valid_to
              ? new Date(cert.valid_to).toISOString()
              : null,
            reason: socket.authorized
              ? null
              : String(socket.authorizationError ?? 'untrusted'),
          };
          socket.destroy();
          resolve(info);
        },
      );
      const timer = setTimeout(() => {
        socket.destroy();
        resolve({ error: 'timeout' });
      }, 8000);
      socket.once('close', () => clearTimeout(timer));
      socket.on('timeout', () => {
        socket.destroy();
        resolve({ error: 'timeout' });
      });
      socket.on('error', (error: NodeJS.ErrnoException) =>
        resolve({ error: error.code ?? 'error' }),
      );
    }),
};

export interface DomainCheckOptions {
  domain: string | undefined;
  canonicalBaseUrl: string | undefined;
  instanceId: string;
  serverAddresses: readonly string[];
  /** Connect here instead of the domain's own address (hairpin NAT, tests). */
  probeAddress?: string | undefined;
  resolver?: DomainResolver;
  probe?: DomainProbe;
}

export async function checkDomain(
  options: DomainCheckOptions,
): Promise<DomainStatus> {
  const domain = options.domain?.trim().toLowerCase() || null;
  const canonical = options.canonicalBaseUrl ?? null;
  let canonicalMatches = false;
  if (domain && canonical) {
    try {
      canonicalMatches = new URL(canonical).hostname === domain;
    } catch {
      canonicalMatches = false;
    }
  }
  const base = {
    domain,
    canonicalBaseUrl: canonical,
    canonicalMatches,
    serverAddresses: [...options.serverAddresses],
  };
  if (!domain)
    return {
      ...base,
      dns: { status: 'skipped', a: [], aaaa: [] },
      pointsHere: 'unknown',
      addressMatch: 'unknown',
      reachability: { status: 'skipped' },
      certificate: { status: 'skipped' },
      local: false,
    };
  const resolver = options.resolver ?? nodeResolver;
  const probe = options.probe ?? nodeProbe;
  const local = isLocalName(domain);
  const [a, aaaa] = local
    ? [[], []]
    : await Promise.all([
        settle(resolver.resolve4(domain)),
        settle(resolver.resolve6(domain)),
      ]);
  const addressMatch =
    options.serverAddresses.length === 0 ||
    (a.length === 0 && aaaa.length === 0)
      ? 'unknown'
      : [...a, ...aaaa].some((address) =>
            options.serverAddresses.includes(address),
          )
        ? 'yes'
        : 'no';
  const resolved = a.length > 0 || aaaa.length > 0;
  const connectTo = options.probeAddress || domain;
  if (!local && !resolved && !options.probeAddress)
    return {
      ...base,
      dns: { status: 'unresolved', a, aaaa },
      pointsHere: 'no',
      addressMatch,
      reachability: { status: 'skipped' },
      certificate: { status: 'skipped' },
      local,
    };
  const [answer, certificate] = await Promise.all([
    probe.instance(domain, connectTo),
    probe.certificate(domain, connectTo),
  ]);
  const reachability: DomainStatus['reachability'] =
    answer.kind === 'unreachable'
      ? { status: 'unreachable', reason: answer.reason }
      : answer.instanceId === options.instanceId
        ? { status: 'ok' }
        : { status: 'other_server' };
  const pointsHere: DomainStatus['pointsHere'] =
    reachability.status === 'ok'
      ? 'yes'
      : reachability.status === 'other_server' || addressMatch === 'no'
        ? 'no'
        : 'unknown';
  return {
    ...base,
    dns: {
      status: resolved ? 'resolved' : local ? 'skipped' : 'unresolved',
      a,
      aaaa,
    },
    pointsHere,
    addressMatch,
    reachability,
    certificate:
      'error' in certificate
        ? { status: 'missing', reason: certificate.error }
        : certificate.trusted
          ? {
              status: 'valid',
              issuer: certificate.issuer,
              validTo: certificate.validTo,
            }
          : {
              status: 'untrusted',
              issuer: certificate.issuer,
              validTo: certificate.validTo,
              reason: certificate.reason,
            },
    local,
  };
}
