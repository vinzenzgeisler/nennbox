import { useEffect, useState } from 'react';
import {
  deriveAccessibleBrandColors,
  type RegistrationFormConfig,
} from '@nennbox/contracts';
import { AppSection, AppSelect, BrandPreview } from '@nennbox/ui';
import { readAdminRoute } from '../shell/adminRoute.js';
import type { AppearanceMessages } from './appearance-copy.js';
export function AppearancePreview({
  config,
  t,
  uploaded = {},
}: {
  config: RegistrationFormConfig;
  t: AppearanceMessages;
  uploaded?: Record<string, string>;
}) {
  const [mobile, setMobile] = useState(false);
  const [identity, setIdentity] = useState<{ id: string; name: string } | null>(
    null,
  );
  const slug = readAdminRoute()?.eventSlug;
  useEffect(() => {
    const controller = new AbortController();
    void fetch('/runtime/bootstrap', { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { organization?: { id: string; name: string } } | null) => {
        if (!controller.signal.aborted && body?.organization)
          setIdentity(body.organization);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);
  const asset = (id: string | null) =>
    id
      ? (uploaded[id] ??
        (identity && slug
          ? '/public/organizations/' +
            encodeURIComponent(identity.id) +
            '/events/' +
            encodeURIComponent(slug) +
            '/registration-assets/' +
            encodeURIComponent(id)
          : undefined))
      : undefined;
  const colors = deriveAccessibleBrandColors(
    config.branding.primaryColor,
    config.branding.accentColor,
  );
  const logo = asset(
    colors.primaryForeground === '#FFFFFF'
      ? (config.branding.logoDarkObjectId ?? config.branding.logoLightObjectId)
      : config.branding.logoLightObjectId,
  );
  const image = asset(config.branding.headerImageObjectId);
  return (
    <AppSection title={t.preview} appearance="card">
      <AppSelect
        label={t.preview}
        value={mobile ? 'mobile' : 'desktop'}
        onChange={(e) => setMobile(e.target.value === 'mobile')}
      >
        <option value="desktop">{t.desktop}</option>
        <option value="mobile">{t.mobile}</option>
      </AppSelect>
      {(['form', 'participant'] as const).map((kind) => (
        <AppSection key={kind} title={t[kind]}>
          <BrandPreview
            kind={kind}
            primary={colors.primarySurface}
            foreground={colors.primaryForeground}
            accent={colors.accentSurface}
            accentForeground={colors.accentForeground}
            rounded={config.branding.corners === 'rounded'}
            mobile={mobile}
            title={t.sample}
            club={identity?.name ?? t.club}
            welcome={config.welcomeText}
            {...(logo ? { logo } : {})}
            {...(image ? { image } : {})}
          />
        </AppSection>
      ))}
    </AppSection>
  );
}
