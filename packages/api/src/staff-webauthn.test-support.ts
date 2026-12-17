import {
  createHash,
  generateKeyPairSync,
  randomBytes,
  sign,
} from 'node:crypto';

export const b64 = (bytes: Uint8Array): string =>
  Buffer.from(bytes).toString('base64url');
const join = (...parts: Uint8Array[]): Buffer =>
  Buffer.concat(parts.map((p) => Buffer.from(p)));

function cborText(value: string): Buffer {
  const bytes = Buffer.from(value, 'utf8');
  return bytes.length < 24
    ? join(Buffer.from([0x60 + bytes.length]), bytes)
    : join(Buffer.from([0x78, bytes.length]), bytes);
}
function cborBytes(value: Uint8Array): Buffer {
  const bytes = Buffer.from(value);
  if (bytes.length < 24) return join(Buffer.from([0x40 + bytes.length]), bytes);
  if (bytes.length < 256) return join(Buffer.from([0x58, bytes.length]), bytes);
  return join(
    Buffer.from([0x59, bytes.length >> 8, bytes.length & 0xff]),
    bytes,
  );
}
function cborInt(value: number): Buffer {
  if (value >= 0)
    return value < 24 ? Buffer.from([value]) : Buffer.from([0x18, value]);
  const n = -1 - value;
  return n < 24 ? Buffer.from([0x20 + n]) : Buffer.from([0x38, n]);
}

/** Real P-256 authenticator fixture producing CBOR attestation and DER ES256 assertions. */
export function createVirtualPasskey(origin: string, rpID: string) {
  const { privateKey, publicKey } = generateKeyPairSync('ec', {
    namedCurve: 'P-256',
  });
  const jwk = publicKey.export({ format: 'jwk' }) as { x: string; y: string };
  const credentialId = randomBytes(16);
  const coseKey = join(
    Buffer.from([0xa5]),
    cborInt(1),
    cborInt(2),
    cborInt(3),
    cborInt(-7),
    cborInt(-1),
    cborInt(1),
    cborInt(-2),
    cborBytes(Buffer.from(jwk.x, 'base64url')),
    cborInt(-3),
    cborBytes(Buffer.from(jwk.y, 'base64url')),
  );
  let counter = 0;

  const authData = (flags: number, count: number, attested = false) => {
    const counter = Buffer.alloc(4);
    counter.writeUInt32BE(count >>> 0);
    const head = join(
      createHash('sha256').update(rpID).digest(),
      Buffer.from([flags]),
      counter,
    );
    if (!attested) return head;
    return join(
      head,
      Buffer.alloc(16),
      Buffer.from([0, credentialId.length]),
      credentialId,
      coseKey,
    );
  };
  const clientData = (type: string, challenge: string, atOrigin: string) =>
    Buffer.from(
      JSON.stringify({
        type,
        challenge,
        origin: atOrigin,
        crossOrigin: false,
      }),
    );

  return {
    credentialId: b64(credentialId),
    register(
      challenge: string,
      options: { origin?: string; rpID?: string; flags?: number } = {},
    ) {
      const data = authData(options.flags ?? 0x45, 0, true);
      const attestationObject = join(
        Buffer.from([0xa3]),
        cborText('fmt'),
        cborText('none'),
        cborText('attStmt'),
        Buffer.from([0xa0]),
        cborText('authData'),
        cborBytes(data),
      );
      return {
        id: b64(credentialId),
        rawId: b64(credentialId),
        type: 'public-key' as const,
        clientExtensionResults: {},
        response: {
          clientDataJSON: b64(
            clientData('webauthn.create', challenge, options.origin ?? origin),
          ),
          attestationObject: b64(attestationObject),
          transports: ['internal'],
        },
      };
    },
    authenticate(
      challenge: string,
      options: {
        origin?: string;
        rpID?: string;
        counter?: number;
        flags?: number;
        tamper?: boolean;
      } = {},
    ) {
      const count = options.counter ?? ++counter;
      const client = clientData(
        'webauthn.get',
        challenge,
        options.origin ?? origin,
      );
      const counterBytes = Buffer.alloc(4);
      counterBytes.writeUInt32BE(count >>> 0);
      const data = options.rpID
        ? join(
            createHash('sha256').update(options.rpID).digest(),
            Buffer.from([options.flags ?? 0x05]),
            counterBytes,
          )
        : authData(options.flags ?? 0x05, count);
      const signature = sign(
        'sha256',
        join(data, createHash('sha256').update(client).digest()),
        privateKey,
      );
      if (options.tamper) signature[signature.length - 1]! ^= 0xff;
      return {
        id: b64(credentialId),
        rawId: b64(credentialId),
        type: 'public-key' as const,
        clientExtensionResults: {},
        response: {
          clientDataJSON: b64(client),
          authenticatorData: b64(data),
          signature: b64(signature),
          userHandle: b64(Buffer.from('user')),
        },
      };
    },
  };
}
