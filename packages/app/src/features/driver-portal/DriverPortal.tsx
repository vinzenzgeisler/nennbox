import { requestPreviewLink } from '../signin/preview-mail-request.js';
import { PreviewMailHint } from '../signin/PreviewMail.js';
import { DriverPortalFrame } from './DriverPortalFrame.js';
import { usePortalPage } from './usePortalPage.js';
import { PortalLocaleProvider } from './PortalLocale.js';
import { portalTranslations } from './portalTranslations.js';
import { useEffect, useState, type FormEvent } from 'react';
import { Banner, Button, Skeleton } from '@nennbox/ui';
import { WithdrawnHealthErasure } from './WithdrawnHealthErasure.js';
import { DriverPortalEmailChange } from './DriverPortalEmailChange.js';
import { DriverPortalStepUp } from './DriverPortalStepUp.js';
import { DriverPortalReady } from './DriverPortalReady.js';
import { DriverPortalDeadLink } from './DriverPortalDeadLink.js';
import { DriverPortalWithdrawDialog } from './DriverPortalWithdrawDialog.js';
import { DriverPortalRequestSent } from './DriverPortalRequestSent.js';
import './driver-portal.css';
import { DriverPortalAccessForm } from './DriverPortalAccessForm.js';
import type { NoticeTone, PortalBranding } from './driverPortalTypes.js';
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
  organizationName = 'NENNBOX',
  organizationLogo,
}: PortalBranding & {
  locale: 'de' | 'en';
  setLocale: (locale: 'de' | 'en') => void;
}) {
  const page = usePortalPage();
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
      setPreviewTicket(await requestPreviewLink({ eventSlug, email, locale }));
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
      return true;
    } catch {
      setNotice(t.uploadError, 'error');
      return false;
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
    <DriverPortalFrame
      organizationName={organizationName}
      organizationLogo={organizationLogo}
      eventSlug={eventSlug}
      locale={locale}
      setLocale={setLocale}
      view={view}
      ready={phase === 'ready'}
      page={page}
    >
      <div className="driver-portal-content">
        {notice && (
          <Banner variant="line" tone={noticeState.tone}>
            {notice}
          </Banner>
        )}
        {phase === 'loading' && <Skeleton label={t.loading} />}
        {phase === 'error' && (
          <Banner variant="line" tone="error" title={t.technicalError}>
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
          <DriverPortalAccessForm
            locale={locale}
            email={email}
            setEmail={setEmail}
            working={working}
            request={request}
          />
        )}
        {phase === 'ready' && view && (
          <DriverPortalReady
            memoryEventSlug={eventSlug}
            view={view}
            page={page}
            onLocaleChange={setLocale}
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
    </DriverPortalFrame>
  );
}

export function DriverPortal({
  eventSlug,
  organizationName,
  organizationLogo,
}: PortalBranding) {
  const [locale, setLocale] = useState<'de' | 'en'>(() =>
    new URLSearchParams(location.search).get('lang') === 'en' ? 'en' : 'de',
  );
  return (
    <PortalLocaleProvider locale={locale}>
      <DriverPortalContent
        eventSlug={eventSlug}
        locale={locale}
        setLocale={setLocale}
        {...(organizationName ? { organizationName } : {})}
        organizationLogo={organizationLogo}
      />
    </PortalLocaleProvider>
  );
}
