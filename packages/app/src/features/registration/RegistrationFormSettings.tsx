import { adminFetch } from '../../auth.js';
import {
  Disclosure,
  AppSettingsEditor,
  AppNotice,
  AppSection,
  AppView,
  useCompactTouch,
} from '@nennbox/ui';
import { useState, type ChangeEvent } from 'react';
import {
  type RegistrationFormConfig,
  type RegistrationCustomField,
} from '@nennbox/contracts';
import { RegistrationChangeRightsSettings } from './RegistrationChangeRightsSettings.js';
import { RegistrationAppearance } from './RegistrationAppearance.js';
import { RegistrationCustomFields } from './RegistrationCustomFields.js';
import {
  RegistrationFeatureOptions,
  RegistrationFormOptions,
} from './RegistrationFormOptions.js';
import { RegistrationFieldsPreview } from './RegistrationFieldsPreview.js';
import { RegistrationPaymentSettings } from './RegistrationPaymentSettings.js';
import { registrationFieldLabels } from './registrationFieldLabels.js';

import {
  changedOverrides,
  useRegistrationConfig,
} from './useRegistrationConfig.js';
import { RegistrationFormLink } from './RegistrationFormLink.js';
import { RegistrationInheritance } from './RegistrationInheritance.js';
import { RegistrationFormActions } from './RegistrationFormActions.js';
import { RegistrationFormScope } from './RegistrationFormScope.js';

type Notice = { text: string; tone: 'success' | 'info' | 'error' };
export function RegistrationFormSettings({
  eventId,
  embedded = false,
  participant = false,
  publicEvent,
}: {
  eventId: string;
  embedded?: boolean;
  participant?: boolean;
  publicEvent?: { slug: string; status: string } | undefined;
}) {
  const compact = useCompactTouch();
  const {
    config,
    organizationConfig,
    setOrganizationConfig,
    overrides,
    setOverrides,
    loaded,
    error,
    isDirty,
    markSaved,
    discard,
  } = useRegistrationConfig(eventId);
  const [scope, setScope] = useState<'organization' | 'event'>(
    eventId ? 'event' : 'organization',
  );
  const [busy, setBusy] = useState(false);
  const [refundProblem, setRefundProblem] = useState<string | null>(null);
  const [showProblems, setShowProblems] = useState(false);
  const [paymentReset, setPaymentReset] = useState(0);
  const [notice, setNotice] = useState<Notice | null>(null);
  const fail = (text: string) => setNotice({ text, tone: 'error' });
  const activeConfig = scope === 'organization' ? organizationConfig : config;
  const updateConfig = (
    updater: (current: RegistrationFormConfig) => RegistrationFormConfig,
  ) => {
    if (scope === 'organization')
      setOrganizationConfig((current) => updater(current));
    else
      setOverrides((current) =>
        changedOverrides(current, config, updater(config)),
      );
  };
  const change = (patch: Partial<RegistrationFormConfig>) =>
    updateConfig((current) => ({ ...current, ...patch }));
  const updateCustomField = (
    key: string,
    patch: Partial<RegistrationCustomField>,
  ) =>
    updateConfig((current) => ({
      ...current,
      customFields: current.customFields.map((field) =>
        field.key === key ? { ...field, ...patch } : field,
      ),
    }));
  const save = async () => {
    if (!loaded || error || busy) return;
    if (refundProblem) {
      setShowProblems(true);
      fail(refundProblem);
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const path =
        scope === 'organization'
          ? '/admin/organization/registration-form-config'
          : `/admin/events/${encodeURIComponent(eventId)}/registration-form-config`;
      const toSave = scope === 'event' ? overrides : activeConfig;
      const response = await adminFetch(path, {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(toSave),
      });
      if (!response.ok) throw new Error();
      markSaved(scope);
      setNotice({ text: 'Einstellungen gespeichert.', tone: 'success' });
    } catch {
      fail('Speichern momentan nicht möglich.');
    } finally {
      setBusy(false);
    }
  };
  const upload = async (
    kind: 'logoLight' | 'logoDark' | 'headerImage',
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    const form = new FormData();
    form.set('kind', kind);
    form.set('file', file);
    const response = await adminFetch(
      '/admin/organization/registration-assets',
      {
        method: 'POST',
        credentials: 'same-origin',
        body: form,
      },
    );
    if (!response.ok) {
      fail('Datei konnte nicht sicher gespeichert werden.');
      return;
    }
    const body = (await response.json()) as { objectId: string };
    updateConfig((current) => ({
      ...current,
      branding: {
        ...current.branding,
        [kind === 'logoLight'
          ? 'logoLightObjectId'
          : kind === 'logoDark'
            ? 'logoDarkObjectId'
            : 'headerImageObjectId']: body.objectId,
      },
    }));
    setNotice({
      text: 'Datei hochgeladen. Änderungen anschließend speichern.',
      tone: 'info',
    });
  };
  if (error)
    return (
      <AppNotice tone="error">
        {error} Speichern ist gesperrt. Bitte die Ansicht erneut öffnen.
      </AppNotice>
    );
  if (!loaded)
    return (
      <section aria-busy="true">
        <p role="status">Einstellungen werden geladen …</p>
      </section>
    );
  const saveBar = (
    <RegistrationFormActions
      busy={busy}
      dirty={isDirty(scope)}
      problem={refundProblem}
      notice={notice}
      onSave={() => void save()}
      onDiscard={() => {
        discard(scope);
        setNotice(null);
        setShowProblems(false);
        setRefundProblem(null);
        setPaymentReset((value) => value + 1);
      }}
    />
  );
  return (
    <AppView>
      <AppSection
        title={participant ? 'Teilnehmerbereich' : 'Formular'}
        hideTitle={compact}
        action={<RegistrationFormLink event={publicEvent} />}
        description={
          participant
            ? 'Festlegen, welche Angaben Teilnehmende nach der Nennung ändern dürfen.'
            : 'Festlegen, welche Angaben Teilnehmende machen. Die Vorschau zeigt jede Änderung sofort.'
        }
      >
        <RegistrationFormScope
          scope={scope}
          onChange={setScope}
          eventId={eventId}
          inheritedFields={overrides.fields === undefined}
        />
        {participant && (
          <RegistrationChangeRightsSettings
            config={activeConfig}
            updateConfig={updateConfig}
          />
        )}
        <AppSettingsEditor
          preview={<RegistrationFieldsPreview config={activeConfig} />}
          secondary={
            <RegistrationFormOptions
              config={activeConfig}
              updateConfig={updateConfig}
              fieldLabels={registrationFieldLabels}
              group="secondary"
            />
          }
        >
          <RegistrationFormOptions
            config={activeConfig}
            updateConfig={updateConfig}
            fieldLabels={registrationFieldLabels}
            group="primary"
          />
        </AppSettingsEditor>
        {scope === 'event' && (
          <Disclosure label="Geltungsbereich · Vererbung und eigene Werte">
            <RegistrationInheritance
              overrides={overrides}
              busy={busy}
              embedded={embedded}
              reset={(key) => {
                setOverrides((current) => {
                  const next = { ...current };
                  delete next[key];
                  return next;
                });
                if (key === 'payments') setPaymentReset((value) => value + 1);
              }}
            />
          </Disclosure>
        )}
        {!participant && (
          <RegistrationChangeRightsSettings
            config={activeConfig}
            updateConfig={updateConfig}
          />
        )}
        {!embedded && (
          <Disclosure label="Eigene Fragen">
            <RegistrationCustomFields
              activeConfig={activeConfig}
              updateConfig={updateConfig}
              updateCustomField={updateCustomField}
              change={change}
            />
          </Disclosure>
        )}
        {!embedded && (
          <Disclosure label="Beifahrer und weitere Veranstaltungsoptionen">
            <RegistrationFeatureOptions
              config={activeConfig}
              updateConfig={updateConfig}
            />
          </Disclosure>
        )}
        {!embedded && (
          <Disclosure label="Erscheinungsbild und Begrüßung">
            <RegistrationAppearance
              activeConfig={activeConfig}
              updateConfig={updateConfig}
              change={change}
              upload={upload}
            />
          </Disclosure>
        )}
        {!embedded && (
          <Disclosure
            label="Zahlungseinstellungen"
            {...(showProblems ? { open: true } : {})}
          >
            <RegistrationPaymentSettings
              key={`${scope}:${paymentReset}`}
              config={activeConfig}
              updateConfig={updateConfig}
              onRefundProblem={setRefundProblem}
              showProblems={showProblems}
            />
          </Disclosure>
        )}
        {saveBar}
      </AppSection>
    </AppView>
  );
}
