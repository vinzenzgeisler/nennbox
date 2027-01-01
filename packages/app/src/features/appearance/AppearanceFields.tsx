import type {
  RegistrationFormConfig,
  RegistrationBranding,
} from '@nennbox/contracts';
import {
  AppTextInput,
  AppSelect,
  AppTextarea,
  AppFileInput,
  AppButton,
  AppValueRow,
} from '@nennbox/ui';
import { RegistrationValueHint } from '../registration/RegistrationValueHint.js';
import type { AppearanceMessages } from './appearance-copy.js';
export const assetKeys = {
  logoLight: 'logoLightObjectId',
  logoDark: 'logoDarkObjectId',
  icon: 'iconObjectId',
  headerImage: 'headerImageObjectId',
} as const;
export type AssetKind = keyof typeof assetKeys;
export function AppearanceFields({
  config,
  change,
  upload,
  disabled,
  t,
  assetsAllowed = true,
}: {
  config: RegistrationFormConfig;
  change: (patch: Partial<RegistrationFormConfig>) => void;
  upload: (kind: AssetKind, file: File) => void;
  disabled: boolean;
  t: AppearanceMessages;
  assetsAllowed?: boolean;
}) {
  const brand = (patch: Partial<RegistrationBranding>) =>
    change({ branding: { ...config.branding, ...patch } });
  return (
    <>
      <RegistrationValueHint area="branding" field="primaryColor" />
      <AppTextInput
        label={t.primary}
        type="color"
        value={config.branding.primaryColor}
        disabled={disabled}
        onChange={(e) => brand({ primaryColor: e.target.value.toUpperCase() })}
      />
      <RegistrationValueHint area="branding" field="accentColor" />
      <AppTextInput
        label={t.accent}
        type="color"
        value={config.branding.accentColor}
        disabled={disabled}
        onChange={(e) => brand({ accentColor: e.target.value.toUpperCase() })}
      />
      <RegistrationValueHint area="branding" field="corners" />
      <AppSelect
        label={t.corners}
        value={config.branding.corners}
        disabled={disabled}
        onChange={(e) =>
          brand({ corners: e.target.value as 'square' | 'rounded' })
        }
      >
        <option value="square">{t.square}</option>
        <option value="rounded">{t.rounded}</option>
      </AppSelect>
      <AppValueRow label={t.font}>{t.fontHint}</AppValueRow>
      {assetsAllowed &&
        (Object.keys(assetKeys) as AssetKind[]).map((kind) => (
          <div key={kind}>
            <AppFileInput
              label={t[kind]}
              chooseLabel={t.choose}
              emptyLabel={t.empty}
              accept={
                kind === 'icon'
                  ? 'image/png'
                  : kind === 'headerImage'
                    ? 'image/png,image/jpeg,image/webp'
                    : 'image/svg+xml,image/png'
              }
              disabled={disabled}
              onChange={(e) => {
                const file = e.currentTarget.files?.[0];
                if (file) upload(kind, file);
                e.currentTarget.value = '';
              }}
            />
            {kind === 'icon' && <small>{t.iconHint}</small>}
            {config.branding[assetKeys[kind]] && (
              <AppButton
                disabled={disabled}
                aria-label={t[kind] + ': ' + t.remove}
                onClick={() => brand({ [assetKeys[kind]]: null })}
              >
                {t.remove}
              </AppButton>
            )}
          </div>
        ))}
      <RegistrationValueHint area="welcomeText" />
      <AppTextarea
        label={t.welcome}
        maxLength={4000}
        value={config.welcomeText}
        disabled={disabled}
        onChange={(e) => change({ welcomeText: e.target.value })}
      />
    </>
  );
}
