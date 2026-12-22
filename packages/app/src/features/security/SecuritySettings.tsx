import { useEffect, useRef, useState } from 'react';
import { AppButton, AppTextInput, AppNotice } from '@nennbox/ui';
import { InlineStepUp } from './InlineStepUp.js';
import { PasswordSettings } from './PasswordSettings.js';
import { requiresStepUp } from './step-up.js';
import { usePasskeyCapability } from '../../usePasskeyCapability.js';
import { PasskeyActions } from './PasskeyActions.js';
import type { AuthLocale } from '../../auth.js';
import {
  listPasskeys,
  listStaffSessions,
  passkeysSupported,
  registerPasskey,
  removePasskey,
  renamePasskey,
  revokeOtherStaffSessions,
  revokeStaffSession,
  type PasskeySummary,
  type StaffSessionSummary,
} from '../../passkeys.js';
import { securityCopy } from './security-copy.js';
import './security.css';
import { securityTimestamp as timestamp } from './securityTimestamp.js';

type EditingPasskey = { id: string; name: string } | null;
export function SecuritySettings({
  locale = 'de',
  section = 'all',
}: {
  locale?: AuthLocale;
  section?: 'all' | 'security' | 'devices';
}) {
  const copy = securityCopy[locale];
  const hostSupported = usePasskeyCapability();
  const supported = hostSupported && passkeysSupported();
  const [passkeys, setPasskeys] = useState<PasskeySummary[]>([]);
  const [sessions, setSessions] = useState<StaffSessionSummary[]>([]);
  const [editing, setEditing] = useState<EditingPasskey>(null);
  const [reauthenticate, setReauthenticate] = useState(false);
  const pending = useRef<{
    task: () => Promise<void>;
    message?: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = async () => {
    try {
      const [keys, devices] = await Promise.all([
        supported ? listPasskeys() : Promise.resolve([]),
        listStaffSessions(locale),
      ]);
      setPasskeys(keys);
      setSessions(devices);
    } catch {
      setError(copy.loadError);
    }
  };

  useEffect(() => {
    let active = true;
    void Promise.all([
      supported ? listPasskeys() : Promise.resolve([]),
      listStaffSessions(locale),
    ])
      .then(([keys, devices]) => {
        if (!active) return;
        setPasskeys(keys);
        setSessions(devices);
        setError(null);
      })
      .catch(() => {
        if (active) setError(copy.loadError);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [copy.loadError, locale, supported]);

  const run = async (task: () => Promise<void>, message?: string) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    setReauthenticate(false);
    try {
      await task();
      if (message) setNotice(message);
      await load();
    } catch (error) {
      if (requiresStepUp(error)) {
        pending.current = { task, ...(message ? { message } : {}) };
        setReauthenticate(true);
      } else setError(copy.actionError);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="nb-security">
      {error && (
        <p role="alert">
          {error}{' '}
          <AppButton tone="ghost" onClick={() => void load()}>
            {copy.retry}
          </AppButton>
        </p>
      )}
      {notice && <AppNotice tone="success">{notice}</AppNotice>}
      {reauthenticate && (
        <InlineStepUp
          locale={locale}
          passkeyAvailable={supported && passkeys.length > 0}
          onCancel={() => {
            pending.current = null;
            setReauthenticate(false);
          }}
          onVerified={async () => {
            const action = pending.current;
            pending.current = null;
            setReauthenticate(false);
            if (action) await run(action.task, action.message);
          }}
        />
      )}
      {section !== 'devices' && (
        <>
          <section className="nb-security-section" aria-label={copy.passkeys}>
            <h3 className="nb-security-label">{copy.passkeys}</h3>
            <p className="nb-security-hint">
              {!hostSupported
                ? copy.domainRequired
                : supported
                  ? copy.passkeyHint
                  : copy.unsupported}
            </p>
            {supported && (
              <>
                {!loading && passkeys.length === 0 && (
                  <p className="nb-security-hint">{copy.empty}</p>
                )}
                <ul className="nb-security-list">
                  {passkeys.map((passkey) => (
                    <li key={passkey.id} className="nb-security-item">
                      {editing?.id === passkey.id ? (
                        <form
                          className="nb-security-add"
                          onSubmit={(event) => {
                            event.preventDefault();
                            if (editing.name.trim())
                              void run(async () => {
                                await renamePasskey(
                                  passkey.id,
                                  editing.name.trim(),
                                );
                                setEditing(null);
                              });
                          }}
                        >
                          <AppTextInput
                            label={copy.nameLabel}
                            value={editing.name}
                            onChange={(event) =>
                              setEditing({
                                id: passkey.id,
                                name: event.target.value,
                              })
                            }
                          />
                          <div className="nb-security-actions">
                            <AppButton
                              tone="ghost"
                              onClick={() => setEditing(null)}
                            >
                              {copy.cancel}
                            </AppButton>
                            <AppButton
                              type="submit"
                              tone="secondary"
                              disabled={busy || !editing.name.trim()}
                            >
                              {copy.save}
                            </AppButton>
                          </div>
                        </form>
                      ) : (
                        <>
                          <div className="nb-security-item-head">
                            <span className="nb-security-item-title">
                              <strong>{passkey.name}</strong>
                              <small>
                                {passkey.lastUsedAt
                                  ? copy.lastUsed(
                                      timestamp(passkey.lastUsedAt, locale),
                                    )
                                  : copy.neverUsed}
                                {' · '}
                                {copy.addedOn(
                                  timestamp(passkey.createdAt, locale),
                                )}
                              </small>
                            </span>
                          </div>
                          <PasskeyActions
                            passkey={passkey}
                            copy={copy}
                            busy={busy}
                            onRename={() =>
                              setEditing({ id: passkey.id, name: passkey.name })
                            }
                            onRemove={() =>
                              void run(() => removePasskey(passkey.id))
                            }
                          />
                        </>
                      )}
                    </li>
                  ))}
                </ul>
                <AppButton
                  tone="primary"
                  disabled={busy || loading || reauthenticate}
                  onClick={() =>
                    void run(
                      () =>
                        registerPasskey(
                          sessions.find((session) => session.current)?.device ??
                            copy.defaultName,
                        ),
                      copy.added,
                    )
                  }
                >
                  {busy ? copy.adding : copy.add}
                </AppButton>
              </>
            )}
          </section>

          <PasswordSettings
            locale={locale}
            passkeyAvailable={supported && passkeys.length > 0}
            onSaved={() => void load()}
          />
        </>
      )}
      {section !== 'security' && (
        <section className="nb-security-section" aria-label={copy.devices}>
          <h3 className="nb-security-label">{copy.devices}</h3>
          <p className="nb-security-hint">{copy.devicesHint}</p>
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
                  <div className="nb-security-actions">
                    <AppButton
                      tone="ghost"
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          await revokeStaffSession(session.id);
                        }, copy.revoked)
                      }
                    >
                      {copy.revoke}
                    </AppButton>
                  </div>
                )}
              </li>
            ))}
          </ul>
          {sessions.length > 1 && (
            <AppButton
              tone="secondary"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await revokeOtherStaffSessions();
                }, copy.othersRevoked)
              }
            >
              {copy.revokeOthers}
            </AppButton>
          )}
        </section>
      )}
    </div>
  );
}
