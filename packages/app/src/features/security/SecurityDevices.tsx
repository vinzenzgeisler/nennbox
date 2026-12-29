import { AppActions, AppButton, AppSection } from '@nennbox/ui';
import type { AuthLocale } from '../../auth.js';
import type { StaffSessionSummary } from '../../passkeys.js';
import { securityCopy } from './security-copy.js';
import { securityTimestamp as timestamp } from './securityTimestamp.js';

export function SecurityDevices({
  sessions,
  locale,
  busy,
  onRevoke,
  onRevokeOthers,
}: {
  sessions: StaffSessionSummary[];
  locale: AuthLocale;
  busy: boolean;
  onRevoke: (id: string) => void;
  onRevokeOthers: () => void;
}) {
  const copy = securityCopy[locale];
  return (
    <AppSection
      appearance="card"
      title={copy.devices}
      description={copy.devicesHint}
    >
      <ul className="nb-security-list">
        {sessions.map((session) => (
          <li key={session.id} className="nb-security-item">
            <div className="nb-security-item-head">
              <span className="nb-security-item-title">
                <strong>{session.device}</strong>
                <small>
                  {copy.lastActive(timestamp(session.lastSeenAt, locale))}
                </small>
              </span>
              {session.current && (
                <span className="nb-security-badge">{copy.current}</span>
              )}
            </div>
            {!session.current && (
              <AppActions>
                <AppButton
                  tone="ghost"
                  disabled={busy}
                  onClick={() => onRevoke(session.id)}
                >
                  {copy.revoke}
                </AppButton>
              </AppActions>
            )}
          </li>
        ))}
      </ul>
      {sessions.length > 1 && (
        <AppButton tone="secondary" disabled={busy} onClick={onRevokeOthers}>
          {copy.revokeOthers}
        </AppButton>
      )}
    </AppSection>
  );
}
