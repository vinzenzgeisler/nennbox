import type { ReactNode } from 'react';
import {
  ParticipantHeading,
  ParticipantShell,
  useCompactTouch,
} from '@nennbox/ui';
import { DriverPortalBrand, DriverPortalHeader } from './DriverPortalHeader.js';
import { LegalLinks } from '../legal/PublicLegalText.js';
import { passengerBrandStyle } from '../passenger/passengerBrand.js';
import { portalTranslations } from './portalTranslations.js';
import type { PortalPage } from './usePortalPage.js';
import type { View } from './driverPortalTypes.js';

export function DriverPortalFrame({
  organizationName,
  organizationLogo,
  eventSlug,
  locale,
  setLocale,
  view,
  ready,
  page,
  children,
}: {
  organizationName: string;
  organizationLogo?: string | undefined;
  eventSlug: string;
  locale: 'de' | 'en';
  setLocale: (locale: 'de' | 'en') => void;
  view: View | null;
  ready: boolean;
  page: PortalPage;
  children: ReactNode;
}) {
  const compact = useCompactTouch();
  const t = portalTranslations[locale];
  const tabs = ready
    ? [
        { id: 'overview', label: t.overview, href: '#portal-overview' },
        {
          id: 'entry',
          label: locale === 'de' ? 'Nennung' : 'Entry',
          href: '#portal-entry',
        },
        { id: 'documents', label: t.documents, href: '#portal-documents' },
        {
          id: 'payment',
          label: locale === 'de' ? 'Zahlungen' : 'Payments',
          href: '#portal-payment',
        },
        {
          id: 'settings',
          label: locale === 'de' ? 'Einstellungen' : 'Settings',
          href: '#portal-settings',
        },
      ]
    : [];
  return (
    <div
      className="driver-portal"
      lang={locale}
      style={passengerBrandStyle}
      data-compact={compact || undefined}
    >
      <ParticipantShell
        brand={
          <DriverPortalBrand
            organizationName={organizationName}
            organizationLogo={organizationLogo}
            eventSlug={eventSlug}
          />
        }
        tools={
          <DriverPortalHeader
            locale={locale}
            setLocale={setLocale}
            authenticated={ready}
            name={view?.entries[0]?.driverName}
          />
        }
        tabs={tabs}
        activeTab={page === 'requests' ? 'entry' : page}
        navigationLabel={
          locale === 'de' ? 'Teilnehmernavigation' : 'Participant navigation'
        }
        footer={
          <>
            <span>
              {organizationName}
              {view ? ' · ' + view.eventName : ''}
            </span>
            <LegalLinks locale={locale} />
          </>
        }
      >
        {!ready && (
          <ParticipantHeading
            title={
              locale === 'de'
                ? 'Zugang zu deinem Teilnehmerbereich'
                : 'Access your participant area'
            }
            description={t.intro}
          />
        )}
        {children}
      </ParticipantShell>
    </div>
  );
}
