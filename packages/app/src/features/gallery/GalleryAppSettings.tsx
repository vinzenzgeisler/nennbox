import { useState } from 'react';
import {
  AppSettingsLayout,
  AppSettingsNav,
  AppSettingsCard,
  AppSettingsList,
  AppSettingsEditor,
  AppSettingsFields,
  AppActions,
  AppButton,
  AppValueRow,
  AppStatusPill,
  AppSection,
  AppPreviewCard,
  AppTextInput,
  AppTextarea,
  AppView,
  SegmentedControl,
} from '@nennbox/ui';

export function GalleryAppSettings() {
  const [active, setActive] = useState('gallery-event');
  const [state, setState] = useState('optional');
  return (
    <AppSection title="App-Design · Einrichtung und Hilfe">
      <AppSettingsList>
        <AppSettingsCard
          title="Veranstaltung"
          description="Termin und Klassen festlegen"
          status={<AppStatusPill status="offen">Eingerichtet</AppStatusPill>}
          onClick={() => setActive('gallery-event')}
        />
        <AppSettingsCard
          title="Teilnahmebedingungen"
          description="Veröffentlichte Texte pflegen"
          onClick={() => setActive('gallery-terms')}
        />
      </AppSettingsList>
      <AppSettingsEditor
        preview={
          <AppPreviewCard>
            <AppSection
              title="Live-Vorschau"
              description="Reagiert auf den Feldmodus."
            >
              {state !== 'hidden' && (
                <AppTextInput
                  label="Telefon · Vorschau"
                  required={state === 'required'}
                />
              )}
            </AppSection>
          </AppPreviewCard>
        }
      >
        <AppSection title="Fahrerfelder" appearance="card">
          <AppSettingsFields>
            <AppValueRow label="Name und E-Mail">Immer Pflicht</AppValueRow>
            <AppValueRow label="Telefon">
              <SegmentedControl
                appearance="app"
                label="Telefon · Feldmodus"
                value={state}
                onChange={setState}
                options={[
                  { value: 'hidden', label: 'Aus' },
                  { value: 'optional', label: 'Freiwillig' },
                  { value: 'required', label: 'Pflicht' },
                ]}
              />
            </AppValueRow>
          </AppSettingsFields>
        </AppSection>
      </AppSettingsEditor>
      <AppActions>
        <AppButton onClick={() => setState('optional')}>
          Telefonfeld auf den freiwilligen Standardwert zurücksetzen
        </AppButton>
      </AppActions>
      <AppView>
        <AppSettingsLayout
          navigation={
            <AppSettingsNav
              items={[
                { id: 'gallery-event', label: 'Veranstaltung' },
                { id: 'gallery-terms', label: 'Teilnahmebedingungen' },
              ]}
              activeId={active}
              onSelect={setActive}
            />
          }
          aside={
            <AppSection title="Öffentliche Nennung" description="Vorschau">
              <AppPreviewCard>
                <strong>Bergrennen</strong>
                <span>12. Juni 2027</span>
              </AppPreviewCard>
            </AppSection>
          }
        >
          {active === 'gallery-event' ? (
            <AppSection
              title="Veranstaltung"
              appearance="card"
              status={<AppStatusPill status="offen">Entwurf</AppStatusPill>}
            >
              <AppTextInput
                label="Beginn"
                type="date"
                defaultValue="2027-06-12"
                hint="Wähle den ersten Veranstaltungstag."
              />
              <SegmentedControl
                appearance="app"
                label="Telefon"
                options={[
                  { value: 'hidden', label: 'Aus' },
                  { value: 'optional', label: 'Freiwillig' },
                  { value: 'required', label: 'Pflicht' },
                ]}
                value={state}
                onChange={setState}
              />
            </AppSection>
          ) : (
            <AppSection title="Teilnahmebedingungen">
              <AppTextarea
                label="Text der Bedingungen"
                hint="Hinterlege die veröffentlichten Bedingungen."
              />
            </AppSection>
          )}
        </AppSettingsLayout>
      </AppView>
    </AppSection>
  );
}
