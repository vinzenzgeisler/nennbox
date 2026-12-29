import { useEffect, useState } from 'react';
import {
  AppView,
  AppActions,
  AppButton,
  AppNotice,
  AppSection,
  AppStatusPill,
  AppValueRow,
} from '@nennbox/ui';
import { adminFetch } from '../../auth.js';

export type DomainStatus = {
  domain: string | null;
  canonicalBaseUrl: string | null;
  canonicalMatches: boolean;
  dns: {
    status: 'resolved' | 'unresolved' | 'skipped';
    a: string[];
    aaaa: string[];
  };
  serverAddresses: string[];
  pointsHere: 'yes' | 'no' | 'unknown';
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

const date = (value: string | null) =>
  value
    ? new Date(value).toLocaleDateString('de-DE', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      })
    : null;

/** What the operator should do next, in the order they should do it. */
export function domainAdvice(status: DomainStatus): string[] {
  if (!status.domain)
    return [
      'Trage in der Datei .env die Zeile NENNBOX_DOMAIN=deine-domain.de ein und starte mit „docker compose up -d“ neu.',
    ];
  if (status.local) return [];
  const steps: string[] = [];
  if (status.dns.status === 'unresolved')
    steps.push(
      `Lege bei deinem Domain-Anbieter einen A-Record für ${status.domain} an, der auf die IPv4-Adresse deines Servers zeigt (bei IPv6 zusätzlich einen AAAA-Record).`,
      'Warte, bis der Eintrag sichtbar ist. Das dauert meist wenige Minuten, manchmal einige Stunden. Danach „Erneut prüfen“.',
    );
  else if (status.pointsHere === 'no')
    steps.push(
      `Die Adresse ${status.domain} zeigt auf einen anderen Server. Ändere den A-Record (und AAAA, falls vorhanden) auf die Adresse dieses Servers.`,
      'Alte Einträge löschen, die noch auf einen früheren Server zeigen. Dann „Erneut prüfen“.',
    );
  else if (status.pointsHere === 'unknown')
    steps.push(
      'Die Prüfung konnte diesen Server unter der Adresse nicht erreichen. Das kann an der Firewall (Ports 80 und 443 müssen offen sein) oder an einem noch nicht bekannten DNS-Eintrag liegen.',
    );
  if (status.pointsHere === 'yes' && status.certificate.status !== 'valid')
    steps.push(
      'Das Zertifikat wird automatisch bei Let’s Encrypt angefordert, sobald die Adresse erreichbar ist. Das dauert ein bis zwei Minuten. Wenn es danach noch fehlt, zeigt „docker compose logs caddy“ den Grund.',
    );
  if (!status.canonicalMatches)
    steps.push(
      'CANONICAL_BASE_URL in der .env passt nicht zur Domain. Entferne diese Zeile oder setze sie auf https://' +
        status.domain +
        ', damit Links in Mails stimmen.',
    );
  return steps;
}

function dnsLabel(status: DomainStatus) {
  if (status.dns.status === 'skipped') return 'Nicht nötig (lokale Adresse)';
  if (status.dns.status === 'unresolved')
    return 'Kein A- oder AAAA-Eintrag gefunden';
  return [...status.dns.a, ...status.dns.aaaa].join(', ');
}

async function fetchStatus(): Promise<DomainStatus> {
  const response = await adminFetch('/admin/domain');
  if (!response.ok) throw new Error('unavailable');
  return (await response.json()) as DomainStatus;
}

/** Read-only status of the public address; changing it stays an `.env` edit in 1.0. */
export function DomainSettings() {
  const [status, setStatus] = useState<DomainStatus | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [run, setRun] = useState(0);
  useEffect(() => {
    let active = true;
    void fetchStatus()
      .then((next) => {
        if (!active) return;
        setStatus(next);
        setState('ready');
      })
      .catch(() => {
        if (active) setState('failed');
      });
    return () => {
      active = false;
    };
  }, [run]);
  const check = () => {
    setState('loading');
    setRun((count) => count + 1);
  };

  const advice = status ? domainAdvice(status) : [];
  const healthy =
    status !== null &&
    status.pointsHere === 'yes' &&
    status.certificate.status === 'valid' &&
    status.canonicalMatches;
  return (
    <AppView>
      <AppSection
        appearance="card"
        title="Domain"
        description="Unter dieser Adresse erreichen Teilnehmende und Team NENNBOX."
      >
        {state === 'failed' && (
          <AppNotice tone="error">
            Der Status konnte nicht geladen werden. Bitte versuche es gleich
            erneut.
          </AppNotice>
        )}
        {status && (
          <>
            <AppValueRow label="Aktuelle Domain">
              {status.domain ?? 'nicht gesetzt'}
            </AppValueRow>
            <AppValueRow label="Adresse in Mails und Links">
              {status.canonicalBaseUrl ?? 'nicht gesetzt'}
            </AppValueRow>
            <AppValueRow label="DNS-Eintrag (A/AAAA)">
              {dnsLabel(status)}
            </AppValueRow>
            <AppValueRow label="Zeigt auf diesen Server">
              <AppStatusPill
                status={
                  status.pointsHere === 'yes'
                    ? 'offen'
                    : status.pointsHere === 'no'
                      ? 'neg'
                      : 'vor'
                }
              >
                {status.pointsHere === 'yes'
                  ? 'Ja'
                  : status.pointsHere === 'no'
                    ? 'Nein'
                    : 'Unklar'}
              </AppStatusPill>
            </AppValueRow>
            <AppValueRow label="Zertifikat (HTTPS)">
              {status.certificate.status === 'valid'
                ? `Gültig bis ${date(status.certificate.validTo) ?? 'unbekannt'}`
                : status.certificate.status === 'untrusted'
                  ? status.local
                    ? 'Lokales Testzertifikat'
                    : 'Noch nicht von einer öffentlichen Stelle bestätigt'
                  : status.certificate.status === 'missing'
                    ? 'Nicht erreichbar'
                    : 'Nicht geprüft'}
            </AppValueRow>
            {healthy && (
              <AppNotice tone="success">
                Alles in Ordnung: Die Domain zeigt auf diesen Server und das
                Zertifikat ist gültig.
              </AppNotice>
            )}
            {advice.length > 0 && (
              <AppNotice tone="warning" title="So geht es weiter">
                <ol>
                  {advice.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
              </AppNotice>
            )}
          </>
        )}
        <AppActions>
          <AppButton onClick={check} disabled={state === 'loading'}>
            {state === 'loading' ? 'Wird geprüft…' : 'Erneut prüfen'}
          </AppButton>
        </AppActions>
      </AppSection>
      <AppSection
        appearance="card"
        title="Domain ändern"
        description="In Version 1.0 geschieht das auf dem Server, nicht hier."
      >
        <ol>
          <li>
            Zeige die neue Domain beim Domain-Anbieter auf diesen Server (A- und
            AAAA-Record).
          </li>
          <li>
            Öffne auf dem Server die Datei <code>.env</code> und ändere die
            Zeile <code>NENNBOX_DOMAIN=…</code>.
          </li>
          <li>
            Starte mit <code>docker compose up -d</code> neu. Das Zertifikat für
            die neue Domain wird automatisch geholt.
          </li>
          <li>
            Bereits verschickte Mails verweisen weiter auf die alte Adresse.
            Halte die alte Domain deshalb noch eine Weile erreichbar.
          </li>
        </ol>
      </AppSection>
    </AppView>
  );
}
