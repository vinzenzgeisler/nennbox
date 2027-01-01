import { MobileSetupHint } from '../shell/MobileSetupHint.js';
import { useCompactTouch } from '@nennbox/ui';
import { useEffect, useMemo, useState } from 'react';
import {
  AppButton,
  AppNotice,
  Button,
  Disclosure,
  SetupWizard,
  TextInput,
  Wordmark,
} from '@nennbox/ui';
import {
  adminFetch,
  getEmailCodeAuth,
  type EmailCodeAuth,
} from '../../auth.js';
import { EmailCodeSignIn } from '../signin/EmailCodeSignIn.js';
import { useAuthLocale } from '../signin/SignInFrame.js';
import { ClubStep } from './ClubStep.js';
import { MailTest } from './MailTest.js';
import { setupCopy } from './setup-copy.js';
import './setup.css';

const tokenPattern = /^[A-Za-z0-9_-]{32,200}$/;
/** Survives a reload between the account step and the end of the assistant. */
const stageKey = 'nennbox.setup.stage';
type Stage = 'token' | 'admin' | 'club' | 'mail' | 'review';
const stageIndex: Record<Stage, number> = {
  token: 0,
  admin: 0,
  club: 1,
  mail: 2,
  review: 3,
};

/** Keep the secret out of requests and referrers: only the fragment carries it. */
function readFragmentToken(): string {
  const token = new URLSearchParams(window.location.hash.slice(1)).get('token');
  if (window.location.hash)
    window.history.replaceState(null, '', window.location.pathname);
  return token && tokenPattern.test(token) ? token : '';
}

function storedStage(): 'club' | 'mail' | null {
  try {
    const value = window.sessionStorage.getItem(stageKey);
    return value === 'club' || value === 'mail' ? value : null;
  } catch {
    return null;
  }
}

function rememberStage(stage: 'club' | 'mail' | null): void {
  try {
    if (stage) window.sessionStorage.setItem(stageKey, stage);
    else window.sessionStorage.removeItem(stageKey);
  } catch {
    /* the assistant still works without it */
  }
}

/**
 * First-start assistant: setup code, first administrator, club details, mail test.
 * Offered while `/auth/config` says `setup`; afterwards it only resumes for the
 * administrator who just created the account, then hands over to the onboarding.
 */
export function SetupPage() {
  const compact = useCompactTouch();
  const [locale, copy, toggleLocale] = useAuthLocale();
  const text = setupCopy[locale];
  const [token, setToken] = useState(readFragmentToken);
  const [entered, setEntered] = useState(token !== '');
  const [open, setOpen] = useState<'loading' | 'open' | 'closed'>('loading');
  const [signedIn, setSignedIn] = useState<'club' | 'mail' | null>(null);
  const [address, setAddress] = useState('');
  const [review, setReview] = useState(false);
  const [mailChecked, setMailChecked] = useState(false);
  const base = getEmailCodeAuth();
  useEffect(() => {
    let active = true;
    const resume = storedStage();
    void fetch('/auth/config', { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : null))
      .then(async (config: { setup?: unknown } | null) => {
        if (!active) return;
        if (config?.setup === true) return setOpen('open');
        // Setup closes the moment the account exists; keep going for that very browser.
        if (resume && (await adminFetch('/admin/session')).ok) {
          setSignedIn(resume);
          return setOpen('open');
        }
        setOpen('closed');
      })
      .catch(() => {
        if (active) setOpen('closed');
      });
    return () => {
      active = false;
    };
  }, []);
  const auth = useMemo<EmailCodeAuth | null>(
    () =>
      base
        ? {
            requestEmailCode: base.requestEmailCode,
            verifyEmailCode: (email, code, _setupToken, rememberMe) =>
              base.verifyEmailCode(email, code, token, rememberMe),
          }
        : null,
    [base, token],
  );
  const stage: Stage = review
    ? 'review'
    : (signedIn ?? (entered ? 'admin' : 'token'));
  const goTo = (next: 'club' | 'mail') => {
    rememberStage(next);
    setSignedIn(next);
  };
  const finish = () => {
    rememberStage(null);
    window.location.assign('/app');
  };

  if (compact)
    return <MobileSetupHint admin authenticated={Boolean(signedIn)} />;

  return (
    <main className="nb-setup-page nb-app-design" lang={locale}>
      <Wordmark />
      {open === 'loading' ? (
        <p role="status">{copy.loading}</p>
      ) : open === 'closed' || !auth ? (
        <>
          <p role="alert">{copy.setupUnavailable}</p>
          <p>
            <a href="/app">{copy.title}</a>
          </p>
        </>
      ) : (
        <SetupWizard
          title={text.stepsLabel}
          steps={text.steps}
          current={stageIndex[stage]}
          label={text.stepsLabel}
          completedLabel={text.stepsDone}
          progressLabel={text.progressLabel}
        >
          {stage === 'review' ? (
            <section className="nb-signin-form">
              <h2>{text.reviewTitle}</h2>
              <p>✓ {text.reviewAccess}</p>
              <p>✓ {text.reviewClub}</p>
              <AppNotice tone={mailChecked ? 'success' : 'warning'}>
                {mailChecked ? text.reviewMail : text.reviewMailUnchecked}
              </AppNotice>
              <AppButton tone="primary" onClick={finish}>
                {text.reviewFinish}
              </AppButton>
              <AppButton tone="ghost" onClick={() => setReview(false)}>
                {text.reviewBack}
              </AppButton>
            </section>
          ) : stage === 'club' ? (
            <ClubStep copy={text} onSaved={() => goTo('mail')} />
          ) : stage === 'mail' ? (
            <section className="nb-signin-form">
              <h1>{text.mailTitle}</h1>
              <p className="nb-signin-lead">{text.mailLead}</p>
              <MailTest
                copy={text}
                locale={locale}
                initialAddress={address}
                actions={(sent) => (
                  <Button
                    type="button"
                    variant={sent ? 'primary' : 'secondary'}
                    size={48}
                    onClick={() => {
                      setMailChecked(sent);
                      setReview(true);
                    }}
                  >
                    {sent ? text.mailContinue : text.mailContinueAnyway}
                  </Button>
                )}
              />
            </section>
          ) : stage === 'admin' ? (
            <>
              <EmailCodeSignIn
                auth={auth}
                copy={copy}
                locale={locale}
                title={text.accessTitle}
                subtitle={copy.setupLead}
                emailHint={copy.setupEmailHint}
                allowPasskey={false}
                onAuthenticated={(email) => {
                  setAddress(email);
                  goTo('club');
                }}
              />
              <Disclosure label={text.preTitle} className="nb-signin-help">
                <p>{text.preLead}</p>
                <MailTest
                  copy={text}
                  locale={locale}
                  initialAddress=""
                  setupToken={token}
                />
              </Disclosure>
            </>
          ) : (
            <form
              className="nb-signin-form"
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                if (tokenPattern.test(token.trim())) {
                  setToken(token.trim());
                  setEntered(true);
                }
              }}
            >
              <h2>{text.accessTitle}</h2>
              <p className="nb-signin-lead">{copy.setupLead}</p>
              <TextInput
                label={copy.setupTokenLabel}
                hint={copy.setupTokenHint}
                name="setup-token"
                autoComplete="off"
                autoFocus
                value={token}
                onChange={(event) => setToken(event.target.value)}
              />
              <Button
                type="submit"
                size={48}
                disabled={!tokenPattern.test(token.trim())}
              >
                {copy.setupNext}
              </Button>
            </form>
          )}
        </SetupWizard>
      )}
      <AppButton
        tone="ghost"
        onClick={toggleLocale}
        lang={locale === 'de' ? 'en' : 'de'}
      >
        {copy.switchLocale}
      </AppButton>
      <small>{copy.edition(window.location.hostname)}</small>
    </main>
  );
}
