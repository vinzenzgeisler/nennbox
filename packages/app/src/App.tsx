import { Skeleton } from '@nennbox/ui';
import { SystemPage } from './features/remote/SystemPage.js';
import { PublicLegalText } from './features/legal/PublicLegalText.js';
import { legalTitles, type LegalKind } from './features/legal/legalTexts.js';
import { InvitationAcceptance } from './features/invitation/InvitationAcceptance.js';
import { isInvitationRoute } from './features/invitation/invitation-session.js';
import { SetupPage } from './features/setup/SetupPage.js';
import { DriverPortal } from './features/driver-portal/DriverPortal.js';
import { ParticipantMemoryPage } from './features/participant-memory/ParticipantMemoryPage.js';
import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import {
  deriveAccessibleBrandColors,
  RuntimeBootstrapResponse,
  type RuntimeBootstrapResponse as RuntimeConfig,
} from '@nennbox/contracts';
import './styles.css';
import {
  Registration,
  RegistrationResume,
  RegistrationVerification,
} from './Registration.js';
import { PassengerLink } from './features/passenger/PassengerLink.js';
import { ComponentGallery } from './ComponentGallery.js';
import { AuthenticatedAdmin } from './AdminApplication.js';

type State =
  | { kind: 'loading' }
  | { kind: 'unavailable' }
  | { kind: 'ready'; config: RuntimeConfig };

// Clickable onboarding prototype (#201). Development builds and builds made with
// VITE_ONBOARDING_PREVIEW=true only; the condition folds to a constant, so a normal
// production build contains neither the route nor the prototype code.
const OnboardingPreview =
  import.meta.env.DEV || import.meta.env.VITE_ONBOARDING_PREVIEW === 'true'
    ? lazy(() => import('./features/onboarding/OnboardingPreview.js'))
    : null;

const RegistrationPreview =
  import.meta.env.DEV || import.meta.env.VITE_REGISTRATION_PREVIEW === 'true'
    ? lazy(
        () => import('./features/registration-preview/RegistrationPreview.js'),
      )
    : null;

export interface AppProps {
  renderContribution?: (config: RuntimeConfig) => ReactNode;
}

export function App({ renderContribution }: AppProps = {}) {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const legalMatch = window.location.pathname.match(/^\/legal\/([^/]+)\/?$/);
  const legalKind =
    legalMatch?.[1] && Object.hasOwn(legalTitles, legalMatch[1])
      ? (legalMatch[1] as LegalKind)
      : null;
  const isInvitation = isInvitationRoute();
  const isOnboardingPreview =
    OnboardingPreview !== null &&
    window.location.pathname === '/app/onboarding-preview';
  const isRegistrationPreview =
    RegistrationPreview !== null &&
    window.location.pathname === '/app/registration-preview';
  const isAdmin =
    !isInvitation &&
    !isRegistrationPreview &&
    !isOnboardingPreview &&
    (window.location.pathname.startsWith('/admin') ||
      window.location.pathname.startsWith('/app') ||
      window.location.pathname === '/auth/callback');
  const isSetup = window.location.pathname === '/setup';
  const isComponentGallery = window.location.pathname === '/components';
  useEffect(() => {
    if (
      legalKind ||
      isInvitation ||
      isSetup ||
      isAdmin ||
      isComponentGallery ||
      isOnboardingPreview ||
      isRegistrationPreview
    )
      return;
    let current = true;
    const eventMatch = window.location.pathname.match(/^\/events\/([^/]+)\//);
    const eventSlug = eventMatch?.[1]
      ? decodeURIComponent(eventMatch[1])
      : null;
    fetch(
      '/runtime/bootstrap' +
        (eventSlug ? '?event=' + encodeURIComponent(eventSlug) : ''),
      {
        credentials: 'same-origin',
        cache: 'no-cache',
      },
    )
      .then((response) => {
        if (!response.ok) throw new Error('Runtime unavailable');
        return response.json();
      })
      .then((payload: unknown) => RuntimeBootstrapResponse.parse(payload))
      .then((config) => {
        if (current) {
          setState({ kind: 'ready', config });
          if (config.branding.iconUrl) {
            let icon =
              document.querySelector<HTMLLinkElement>('link[rel="icon"]');
            if (!icon) {
              icon = document.createElement('link');
              icon.rel = 'icon';
              document.head.append(icon);
            }
            icon.href = config.branding.iconUrl;
            icon.type = 'image/png';
          }
        }
      })
      .catch(() => {
        if (current) setState({ kind: 'unavailable' });
      });
    return () => {
      current = false;
    };
  }, [
    legalKind,
    isInvitation,
    isSetup,
    isAdmin,
    isComponentGallery,
    isOnboardingPreview,
    isRegistrationPreview,
  ]);

  if (legalKind) return <PublicLegalText key={legalKind} kind={legalKind} />;

  if (isInvitation) return <InvitationAcceptance />;

  if (isSetup) return <SetupPage />;

  if (isComponentGallery) return <ComponentGallery />;

  if (isOnboardingPreview && OnboardingPreview)
    return (
      <Suspense fallback={<Skeleton label="NENNBOX lädt…" />}>
        <OnboardingPreview />
      </Suspense>
    );

  if (isRegistrationPreview && RegistrationPreview)
    return (
      <Suspense fallback={<Skeleton label="NENNBOX lädt…" />}>
        <RegistrationPreview />
      </Suspense>
    );

  if (isAdmin) return <AuthenticatedAdmin />;

  if (state.kind === 'loading')
    return (
      <main className="shell" aria-busy="true">
        <Skeleton label="NENNBOX lädt…" />
      </main>
    );
  if (state.kind === 'unavailable') return <SystemPage code="500" />;

  const { config } = state;
  if (/^\/participant-memory(?:\/delete)?\/?$/.test(window.location.pathname))
    return (
      <main className="shell registration-shell">
        <ParticipantMemoryPage
          organizationId={config.organization.id}
          organizationName={config.organization.name}
          organizationLogo={config.branding.logoUrl ?? undefined}
          eventSlug={config.activeEvent?.slug}
        />
      </main>
    );
  if (window.location.pathname === '/registration/verify')
    return (
      <main className="shell">
        <RegistrationVerification
          locale={config.locale}
          memoryEventSlug={config.activeEvent?.slug}
        />
      </main>
    );
  const driverPortalMatch = window.location.pathname.match(
    /^\/events\/([^/]+)\/my-entry\/?$/,
  );
  if (driverPortalMatch)
    return (
      <main
        className="shell registration-shell"
        style={(() => {
          const colors = deriveAccessibleBrandColors(
            config.branding.primaryColor,
            config.branding.accentColor,
          );
          return {
            '--brand-primary': colors.primarySurface,
            '--brand-primary-text': colors.primaryForeground,
            '--brand-accent': colors.accentSurface,
            '--brand-accent-text': colors.accentForeground,
            '--brand-link': colors.linkColor,
          } as import('react').CSSProperties;
        })()}
      >
        <DriverPortal
          eventSlug={decodeURIComponent(driverPortalMatch[1]!)}
          organizationName={config.organization.name}
          organizationLogo={config.branding.logoUrl ?? undefined}
        />
      </main>
    );
  if (window.location.pathname === '/passenger')
    return (
      <main className="shell registration-shell">
        <PassengerLink locale={config.locale} />
      </main>
    );
  if (window.location.pathname === '/registration/resume')
    return (
      <main className="shell">
        <RegistrationResume organizationId={config.organization.id} />
      </main>
    );
  const registrationMatch = window.location.pathname.match(
    /^\/events\/([^/]+)\/register\/?$/,
  );
  if (registrationMatch)
    return (
      <main className="shell registration-shell">
        <Registration
          organizationId={config.organization.id}
          eventSlug={decodeURIComponent(registrationMatch[1]!)}
          defaultLocale={config.locale}
        />
      </main>
    );
  if (window.location.pathname !== '/') return <SystemPage code="404" />;
  return (
    <main
      className="shell"
      style={
        {
          '--brand-primary': config.branding.primaryColor,
          '--brand-accent': config.branding.accentColor,
        } as React.CSSProperties
      }
    >
      <header className="masthead">
        {config.branding.logoUrl ? (
          <img className="logo" src={config.branding.logoUrl} alt="" />
        ) : null}
        <div>
          <p className="eyebrow">NENNBOX · {config.deploymentMode}</p>
          <h1>{config.organization.name}</h1>
        </div>
      </header>
      {config.activeEvent ? (
        <section aria-labelledby="event-title">
          <h2 id="event-title">{config.activeEvent.name}</h2>
          {config.branding.eventImageUrl ? (
            <img
              className="event-image"
              src={config.branding.eventImageUrl}
              alt=""
            />
          ) : null}
        </section>
      ) : (
        <p>No active event.</p>
      )}
      {config.branding.contactEmail ? (
        <p>
          <a href={`mailto:${config.branding.contactEmail}`}>Contact</a>
        </p>
      ) : null}
      {config.legalLinks.length ? (
        <nav aria-label="Legal information">
          <ul>
            {config.legalLinks.map((link) => (
              <li key={link.href}>
                <a href={link.href}>{link.label}</a>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
      {renderContribution?.(config) ?? null}
    </main>
  );
}
