import { PreviewMailHint } from '../signin/PreviewMail.js';
import { DriverPortalHeader } from './DriverPortalHeader.js';
import { PortalLocaleProvider } from './PortalLocale.js';
import { portalTranslations } from './portalTranslations.js';
import { useEffect, useState, type FormEvent } from 'react';
import { Banner, Button, Field } from '@nennbox/ui';
import { WithdrawnHealthErasure } from './WithdrawnHealthErasure.js';
import { DriverPortalEmailChange } from './DriverPortalEmailChange.js';
import { DriverPortalStepUp } from './DriverPortalStepUp.js';
import { DriverPortalReady } from './DriverPortalReady.js';
import { DriverPortalDeadLink } from './DriverPortalDeadLink.js';
import { DriverPortalWithdrawDialog } from './DriverPortalWithdrawDialog.js';
import { DriverPortalRequestSent } from './DriverPortalRequestSent.js';
import { passengerBrandStyle } from '../passenger/passengerBrand.js';
import './driver-portal.css';
import type { NoticeTone } from './driverPortalTypes.js';
import { usePortalChangeActions } from './usePortalChangeActions.js';

import {
  json,
  portalUrl,
  useDriverPortalAccess,
} from './useDriverPortalAccess.js';

export function DriverPortalContent({
  eventSlug,
  locale,
  setLocale,
}: {
  eventSlug: string;
  locale: 'de' | 'en';
  setLocale: (locale: 'de' | 'en') => void;
}) {
  const t = portalTranslations[locale];
  const [previewTicket, setPreviewTicket] = useState<string>();
  const [email, setEmail] = useState('');
  const {
    phase,
    setPhase,
    view,
    setView,
    refresh,
    retry,
    erasureEntryId,
    setErasureEntryId,
  } = useDriverPortalAccess();
  const [noticeState, setNoticeState] = useState<{
    message: string;
    tone: NoticeTone;
  }>(() => {
    const result = new URLSearchParams(location.search).get('payment');
    if (result === 'success' || result === 'return')
      return { message: t.paymentThanks, tone: 'success' };
    return result === 'cancelled'
      ? { message: t.paymentCancelled, tone: 'error' }
      : { message: '', tone: 'success' };
  });
  const notice = noticeState.message;
  const setNotice = (message: string, tone: NoticeTone = 'success') =>
    setNoticeState({ message, tone });
  const [working, setWorking] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [withdrawId, setWithdrawId] = useState<string | null>(null);
  const [stepUpOpen, setStepUpOpen] = useState(false);
  const [emailChangeOpen, setEmailChangeOpen] = useState(false);
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (!params.has('payment')) return;
    params.delete('payment');
    const search = params.toString();
    history.replaceState(
      history.state,
      '',
      location.pathname + (search ? `?${search}` : '') + location.hash,
    );
  }, []);
  // Opens the embedded checkout inside the payment panel; the panel asks the
  // server for the checkout itself and handles an already running payment.
  const pay = async () => {
    setNotice('');
    setCheckoutOpen(true);
  };
  const cancelPayment = async () => {
    setWorking(true);
    setNotice('');
    try {
      await json(`${portalUrl}/payment/cancel`, 'POST', {});
      setCheckoutOpen(false);
      await refresh();
      setNotice(t.cancelSuccess);
    } catch {
      setNotice(t.cancelError, 'error');
    } finally {
      setWorking(false);
    }
  };
  const request = async (event?: FormEvent) => {
    event?.preventDefault();
    setWorking(true);
    try {
      setPreviewTicket(undefined);
      const response = await fetch(`${portalUrl}/request`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventSlug, email, locale }),
      });
      if (!response.ok) throw new Error('Request failed');
      setPreviewTicket(
        response.headers.get('X-Nennbox-Preview-Request') ?? undefined,
      );
      setPhase('sent');
    } catch {
      setNotice(t.requestError, 'error');
    } finally {
      setWorking(false);
    }
  };
  const upload = async (entryId: string, typeKey: string, file: File) => {
    setWorking(true);
    setNotice('');
    try {
      const form = new FormData();
      form.set('file', file);
      form.set('typeKey', typeKey);
      const response = await fetch(
        `${portalUrl}/entries/${entryId}/documents`,
        { method: 'POST', credentials: 'same-origin', body: form },
      );
      if (!response.ok) throw new Error();
      await refresh();
      setNotice(t.uploadSuccess);
    } catch {
      setNotice(t.uploadError, 'error');
    } finally {
      setWorking(false);
    }
  };
  const changeActions = usePortalChangeActions({
    refresh,
    setWorking,
    setNotice,
    onStepUpRequired: () => setStepUpOpen(true),
  });
  const withdraw = async () => {
    if (!withdrawId) return;
    setWorking(true);
    try {
      await json(`${portalUrl}/entries/${withdrawId}/withdraw`, 'POST', {
        confirmed: true,
      });
      try {
        await refresh();
      } catch {
        setView(null);
        setErasureEntryId(withdrawId);
        setPhase('invalid');
      }
      setNotice(t.withdrawSuccess);
    } catch {
      setNotice(t.withdrawError, 'error');
    } finally {
      setWorking(false);
      setWithdrawId(null);
    }
  };
  return (
    <div className="driver-portal" lang={locale} style={passengerBrandStyle}>
      <div className="driver-portal-hero">
        <DriverPortalHeader locale={locale} setLocale={setLocale} />
        <div className="driver-portal-intro">
          <p className="driver-portal-eyebrow">{t.event}</p>
          {view && (
            <p className="driver-portal-date">
              {new Intl.DateTimeFormat(locale === 'de' ? 'de-DE' : 'en-GB', {
                day: 'numeric',
                month: 'long',
                year: 'numeric',
                timeZone: 'UTC',
              }).format(new Date(`${view.startsOn}T00:00:00.000Z`))}
            </p>
          )}
          <h1>{view?.eventName ?? t.myEntry}</h1>
          <p>{t.intro}</p>
        </div>
      </div>
      <div className="driver-portal-content">
        {notice && <Banner tone={noticeState.tone}>{notice}</Banner>}
        {phase === 'loading' && <p role="status">{t.loading}</p>}
        {phase === 'error' && (
          <Banner tone="error" title={t.technicalError}>
            {t.loadError}
            <Button variant="text" onClick={() => void retry()}>
              {t.retry}
            </Button>
          </Banner>
        )}
        {erasureEntryId && <WithdrawnHealthErasure entryId={erasureEntryId} />}
        {phase === 'invalid' && !erasureEntryId && (
          <DriverPortalDeadLink
            working={working}
            onNewLink={() => setPhase('request')}
            onNotice={setNotice}
          />
        )}
        {phase === 'sent' && <PreviewMailHint ticket={previewTicket} />}
        {phase === 'sent' && (
          <DriverPortalRequestSent
            locale={locale}
            email={email}
            working={working}
            resend={() => void request()}
            otherAddress={() => setPhase('request')}
          />
        )}
        {phase === 'request' && (
          <section className="driver-portal-panel">
            <h2>{t.requestTitle}</h2>
            <p>{t.requestHint}</p>
            <form onSubmit={(event) => void request(event)}>
              <Field
                label={t.email}
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
              <Button type="submit" disabled={working}>
                {t.send}
              </Button>
            </form>
          </section>
        )}
        {phase === 'ready' && view && (
          <DriverPortalReady
            view={view}
            working={working}
            upload={upload}
            changeActions={changeActions}
            pay={pay}
            checkoutOpen={checkoutOpen}
            cancelPayment={cancelPayment}
            setWithdrawId={setWithdrawId}
            onLogout={() => {
              void json(`${portalUrl}/logout`, 'POST').finally(() => {
                setView(null);
                setPhase('request');
              });
            }}
            onLogoutAll={() => {
              void json(`${portalUrl}/logout-all`, 'POST').finally(() => {
                setView(null);
                setPhase('request');
              });
            }}
            onEmailChange={() => {
              if (view.stepUpLocked) setStepUpOpen(true);
              else setEmailChangeOpen(true);
            }}
            onUnlock={() => setStepUpOpen(true)}
          />
        )}
      </div>
      {emailChangeOpen && (
        <DriverPortalEmailChange
          onClose={() => setEmailChangeOpen(false)}
          onStepUp={() => setStepUpOpen(true)}
          onChanged={() => {
            setEmailChangeOpen(false);
            setView(null);
            setPhase('request');
            setNotice(
              locale === 'de'
                ? 'E-Mail-Adresse geändert. Bitte fordere einen neuen Link an.'
                : 'Email address changed. Please request a new link.',
            );
          }}
        />
      )}
      <DriverPortalStepUp
        open={stepUpOpen}
        challenge={view?.stepUpChallenge}
        onClose={() => setStepUpOpen(false)}
        onConfirmed={() => void refresh().catch(() => undefined)}
      />
      <DriverPortalWithdrawDialog
        withdrawId={withdrawId}
        working={working}
        onCancel={() => setWithdrawId(null)}
        onConfirm={() => void withdraw()}
      />
    </div>
  );
}

export function DriverPortal({ eventSlug }: { eventSlug: string }) {
  const [locale, setLocale] = useState<'de' | 'en'>(() =>
    new URLSearchParams(location.search).get('lang') === 'en' ? 'en' : 'de',
  );
  return (
    <PortalLocaleProvider locale={locale}>
      <DriverPortalContent
        eventSlug={eventSlug}
        locale={locale}
        setLocale={setLocale}
      />
    </PortalLocaleProvider>
  );
}
