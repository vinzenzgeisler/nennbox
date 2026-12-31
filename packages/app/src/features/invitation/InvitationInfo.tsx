import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { ErrorPage } from '@nennbox/ui';
import { invitationRoleCopy, invitationTeamLabel } from '@nennbox/contracts';
import { z } from 'zod';
import { TeamRoleSchema } from '@nennbox/contracts';
import { SignInFrame, useAuthLocale } from '../signin/SignInFrame.js';

const infoSchema = z.object({
  organizationName: z.string(),
  role: TeamRoleSchema,
  invitedBy: z.string().nullable(),
  logoUrl: z.string().nullable(),
  /** Only for event-scoped invitations: the events this access is limited to. */
  eventNames: z.array(z.string()).default([]),
});
type Info = z.infer<typeof infoSchema>;
export const InvitationLocale = createContext<ReturnType<
  typeof useAuthLocale
> | null>(null);
export function useInvitationLocale() {
  const locale = useContext(InvitationLocale);
  if (!locale) throw new Error('Invitation locale unavailable');
  return locale;
}

/** No bootstrap, admin requests or authentication until a valid link is resolved. */
export function InvitationInfo({
  token,
  children,
}: {
  token: string | null;
  children: ReactNode;
}) {
  const [locale, copy, toggleLocale] = useAuthLocale();
  const [info, setInfo] = useState<Info | null>(null);
  const [failed, setFailed] = useState(!token);
  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    void fetch('/public/team-invitations/info', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error('unavailable');
        const result = infoSchema.parse(await response.json());
        if (!controller.signal.aborted) setInfo(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [token]);
  const en = locale === 'en';
  if (failed)
    return (
      <SignInFrame
        copy={copy}
        locale={locale}
        onToggleLocale={toggleLocale}
        participantHint={false}
      >
        <ErrorPage
          code="404"
          headingLevel={1}
          title={en ? 'Invitation unavailable' : 'Einladung nicht verfügbar'}
          description={
            token
              ? en
                ? 'This invitation is invalid, expired, revoked or already accepted. Please ask the team for a new invitation.'
                : 'Diese Einladung ist ungültig, abgelaufen, widerrufen oder bereits angenommen. Bitte das Team um eine neue Einladung bitten.'
              : copy.inviteBroken
          }
        />
      </SignInFrame>
    );
  if (!info)
    return (
      <SignInFrame
        copy={copy}
        locale={locale}
        onToggleLocale={toggleLocale}
        participantHint={false}
      >
        <p role="status">{copy.loading}</p>
      </SignInFrame>
    );
  const role = invitationRoleCopy(
    info.role,
    locale,
    info.eventNames.length > 0,
  );
  const inviter =
    info.invitedBy || invitationTeamLabel(info.organizationName, locale);
  return (
    <InvitationLocale value={[locale, copy, toggleLocale]}>
      <SignInFrame
        copy={copy}
        locale={locale}
        onToggleLocale={toggleLocale}
        participantHint={false}
      >
        <header lang={locale}>
          {info.logoUrl && (
            <img
              src={info.logoUrl}
              alt={info.organizationName}
              width={96}
              height={96}
            />
          )}
          <h1>{info.organizationName}</h1>
          <p>
            {en
              ? inviter +
                ' invited you to ' +
                info.organizationName +
                ' as ' +
                role.label +
                '.'
              : inviter +
                ' hat dich zu ' +
                info.organizationName +
                ' als ' +
                role.label +
                ' eingeladen.'}
          </p>
          <p>{role.description}</p>
          {info.eventNames.length > 0 && (
            <p>
              {(en ? 'Access limited to: ' : 'Zugang nur zu: ') +
                info.eventNames.join(', ') +
                '.'}
            </p>
          )}
        </header>
        {children}
      </SignInFrame>
    </InvitationLocale>
  );
}
