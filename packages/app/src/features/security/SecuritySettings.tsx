import { useEffect, useState } from 'react';
import { Button, TextInput } from '@nennbox/ui';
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

function timestamp(value: string, locale: AuthLocale): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(locale === 'de' ? 'de-DE' : 'en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

export function SecuritySettings({ locale = 'de' }: { locale?: AuthLocale }) {
  const copy = securityCopy[locale];
  const supported = passkeysSupported();
  const [passkeys, setPasskeys] = useState<PasskeySummary[]>([]);
  const [sessions, setSessions] = useState<StaffSessionSummary[]>([]);
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(
    null,
  );
  const [removing, setRemoving] = useState<string | null>(null);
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
    try {
      await task();
      if (message) setNotice(message);
      await load();
    } catch {
      setError(copy.actionError);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="nb-security">
      {error && (
        <p role="alert">
          {error}{' '}
          <Button variant="text" size={32} onClick={() => void load()}>
            {copy.retry}
          </Button>
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      <section className="nb-security-section" aria-label={copy.passkeys}>
        <h3 className="nb-security-label">{copy.passkeys}</h3>
        <p className="nb-security-hint">
          {supported ? copy.passkeyHint : copy.unsupported}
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
                      <TextInput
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
                        <Button
                          variant="text"
                          size={40}
                          onClick={() => setEditing(null)}
                        >
                          {copy.cancel}
                        </Button>
                        <Button
                          type="submit"
                          variant="secondary"
                          size={40}
                          disabled={busy || !editing.name.trim()}
                        >
                          {copy.save}
                        </Button>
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
                            {copy.addedOn(timestamp(passkey.createdAt, locale))}
                          </small>
                        </span>
                      </div>
                      {removing === passkey.id ? (
                        <div className="nb-security-confirm" role="alert">
                          <span>{copy.removeConfirm}</span>
                          <span className="nb-security-actions">
                            <Button
                              variant="text"
                              size={32}
                              onClick={() => setRemoving(null)}
                            >
                              {copy.cancel}
                            </Button>
                            <Button
                              variant="secondary"
                              size={32}
                              disabled={busy}
                              onClick={() =>
                                void run(async () => {
                                  await removePasskey(passkey.id);
                                  setRemoving(null);
                                })
                              }
                            >
                              {copy.remove}
                            </Button>
                          </span>
                        </div>
                      ) : (
                        <div className="nb-security-actions">
                          <Button
                            variant="text"
                            size={32}
                            onClick={() =>
                              setEditing({ id: passkey.id, name: passkey.name })
                            }
                          >
                            {copy.rename}
                          </Button>
                          <Button
                            variant="text"
                            size={32}
                            onClick={() => setRemoving(passkey.id)}
                          >
                            {copy.remove}
                          </Button>
                        </div>
                      )}
                    </>
                  )}
                </li>
              ))}
            </ul>
            <form
              className="nb-security-add"
              onSubmit={(event) => {
                event.preventDefault();
                if (name.trim())
                  void run(async () => {
                    await registerPasskey(name.trim());
                    setName('');
                  }, copy.added);
              }}
            >
              <TextInput
                label={copy.nameLabel}
                placeholder={copy.namePlaceholder}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
              <Button type="submit" size={48} disabled={busy || !name.trim()}>
                {busy ? copy.adding : copy.add}
              </Button>
            </form>
          </>
        )}
      </section>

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
                  <Button
                    variant="text"
                    size={32}
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await revokeStaffSession(session.id);
                      }, copy.revoked)
                    }
                  >
                    {copy.revoke}
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
        {sessions.length > 1 && (
          <Button
            variant="secondary"
            size={40}
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await revokeOtherStaffSessions();
              }, copy.othersRevoked)
            }
          >
            {copy.revokeOthers}
          </Button>
        )}
      </section>
    </div>
  );
}
