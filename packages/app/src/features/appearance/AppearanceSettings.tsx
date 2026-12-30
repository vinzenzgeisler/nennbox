import { useState } from 'react';
import {
  deriveAccessibleBrandColors,
  type RegistrationFormConfig,
} from '@nennbox/contracts';
import {
  AppActions,
  AppButton,
  AppNotice,
  AppSection,
  AppSelect,
  AppSettingsEditor,
  AppView,
} from '@nennbox/ui';
import { adminFetch } from '../../auth.js';
import { useSessionPermission } from '../shell/SessionPermissions.js';
import { detectAuthLocale } from '../signin/signin-copy.js';
import {
  useRegistrationConfig,
  changedOverrides,
} from '../registration/useRegistrationConfig.js';
import { appearanceCopy } from './appearance-copy.js';
import {
  AppearanceFields,
  assetKeys,
  type AssetKind,
} from './AppearanceFields.js';
import { AppearancePreview } from './AppearancePreview.js';
import { useUploadedPreviews } from './useUploadedPreviews.js';
export function AppearanceSettings({
  eventId,
  locale = detectAuthLocale(),
}: {
  eventId: string;
  locale?: 'de' | 'en';
}) {
  const t = appearanceCopy[locale].messages;
  const previews = useUploadedPreviews();
  const state = useRegistrationConfig(eventId);
  const [scope, setScope] = useState<'organization' | 'event'>(
    eventId ? 'event' : 'organization',
  );
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{
    text: string;
    tone: 'error' | 'success' | 'info';
  } | null>(null);
  const orgWrite = useSessionPermission('organization:update');
  const eventWrite = useSessionPermission('event:write');
  const canEdit = scope === 'organization' ? orgWrite : eventWrite;
  const config =
    scope === 'organization' ? state.organizationConfig : state.config;
  const path =
    scope === 'organization'
      ? '/admin/organization'
      : '/admin/events/' + encodeURIComponent(eventId);
  const change = (patch: Partial<RegistrationFormConfig>) => {
    if (!canEdit || busy) return;
    setNotice(null);
    if (scope === 'organization')
      state.setOrganizationConfig((current) => ({ ...current, ...patch }));
    else
      state.setOverrides((current) =>
        changedOverrides(current, state.config, { ...state.config, ...patch }),
      );
  };
  const upload = async (kind: AssetKind, file: File) => {
    if (!canEdit || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const form = new FormData();
      form.set('kind', kind);
      form.set('file', file);
      const response = await adminFetch(path + '/registration-assets', {
        method: 'POST',
        body: form,
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => ({ error: '' }))) as {
          error?: string;
        };
        throw new Error(
          body.error === 'Invalid image size'
            ? t.invalidSize
            : body.error === 'Unsupported or unsafe image' ||
                body.error === 'Invalid image'
              ? t.invalidImage
              : t.uploadError,
        );
      }
      const body = (await response.json()) as { objectId: string };
      previews.remember(body.objectId, file);
      const branding = { ...config.branding, [assetKeys[kind]]: body.objectId };
      if (scope === 'organization')
        state.setOrganizationConfig((current) => ({ ...current, branding }));
      else state.setOverrides((current) => ({ ...current, branding }));
      setNotice({ tone: 'info', text: t.uploaded });
    } catch (error) {
      setNotice({
        tone: 'error',
        text: error instanceof Error ? error.message : t.uploadError,
      });
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    if (!canEdit || busy || !state.loaded || state.error) return;
    setBusy(true);
    setNotice(null);
    try {
      const response = await adminFetch(path + '/registration-form-config', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(
          scope === 'organization' ? state.organizationConfig : state.overrides,
        ),
      });
      if (!response.ok) throw new Error();
      state.markSaved(scope);
      setNotice({ tone: 'success', text: t.saved });
    } catch {
      setNotice({ tone: 'error', text: t.error });
    } finally {
      setBusy(false);
    }
  };
  if (state.error) return <AppNotice tone="error">{t.loadError}</AppNotice>;
  if (!state.loaded) return <p role="status">{t.loading}</p>;
  const derived = deriveAccessibleBrandColors(
    config.branding.primaryColor,
    config.branding.accentColor,
  );
  const inherited =
    state.overrides.branding === undefined &&
    state.overrides.welcomeText === undefined;
  return (
    <AppView>
      <AppSection title={t.title} description={t.description}>
        <AppSelect
          label={t.scope}
          value={scope}
          disabled={busy}
          onChange={(e) => {
            setScope(e.target.value as typeof scope);
            setNotice(null);
          }}
        >
          <option value="organization">{t.organization}</option>
          {eventId && <option value="event">{t.event}</option>}
        </AppSelect>
        {scope === 'event' && (
          <small>{inherited ? t.inherited : t.overridden}</small>
        )}
        {!canEdit && <AppNotice tone="info">{t.readOnly}</AppNotice>}
        {notice && <AppNotice tone={notice.tone}>{notice.text}</AppNotice>}
        <AppSettingsEditor
          preview={
            <AppearancePreview
              config={config}
              t={t}
              uploaded={previews.uploaded}
            />
          }
        >
          {derived.contrastNotice && (
            <AppNotice tone="warning">{t.contrast}</AppNotice>
          )}
          <AppearanceFields
            config={config}
            change={change}
            upload={(kind, file) => void upload(kind, file)}
            disabled={!canEdit || busy}
            t={t}
          />
        </AppSettingsEditor>
        {canEdit && (
          <AppActions>
            <AppButton
              tone="primary"
              disabled={busy || !state.isDirty(scope)}
              onClick={() => void save()}
            >
              {busy ? t.saving : t.save}
            </AppButton>
            <AppButton
              disabled={busy || !state.isDirty(scope)}
              onClick={() => {
                state.discard(scope);
                setNotice(null);
              }}
            >
              {t.discard}
            </AppButton>
            {scope === 'event' && (
              <AppButton
                disabled={busy || inherited}
                onClick={() => {
                  state.setOverrides((current) => {
                    const next = { ...current };
                    delete next.branding;
                    delete next.welcomeText;
                    return next;
                  });
                  setNotice(null);
                }}
              >
                {t.reset}
              </AppButton>
            )}
          </AppActions>
        )}
      </AppSection>
    </AppView>
  );
}
