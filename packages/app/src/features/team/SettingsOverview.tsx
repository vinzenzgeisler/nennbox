import { useEffect, useState } from 'react';
import {
  AppNotice,
  AppButton,
  AppSection,
  AppTextInput,
  AppStatusPill,
  MobileRow,
  MobileGlyph,
  useCompactTouch,
} from '@nennbox/ui';
import { adminFetch } from '../../auth.js';
import { useRegistrationConfig } from '../registration/useRegistrationConfig.js';
import {
  settingsGroups,
  settingsIndex,
  settingsSections,
  matchesSetting,
  type SettingsSection,
  type SettingEntry,
} from './settingsIndex.js';
import './settings-overview.css';

type State = { label: string; warning?: boolean };
export function SettingsOverview({
  eventId,
  canManageModules,
  onOpen,
}: {
  eventId: string;
  canManageModules: boolean;
  onOpen: (section: SettingsSection, field?: string) => void;
}) {
  const compact = useCompactTouch();
  const [query, setQuery] = useState('');
  const { config, loaded, error } = useRegistrationConfig(eventId);
  const [checks, setChecks] = useState<Record<string, State>>({});
  useEffect(() => {
    const controller = new AbortController();
    const check = async (
      path: string,
      key: string,
      inspect: (data: unknown) => State,
    ) => {
      try {
        const response = await adminFetch(path, {
          signal: controller.signal,
          cache: 'no-store',
        });
        if (!response.ok) throw new Error();
        const state = inspect(await response.json());
        if (!controller.signal.aborted)
          setChecks((current) => ({ ...current, [key]: state }));
      } catch {
        if (!controller.signal.aborted)
          setChecks((current) => ({
            ...current,
            [key]: { label: 'Nicht geprüft' },
          }));
      }
    };
    void check('/admin/organization', 'club', (data) => {
      const club = data as { name?: string; address?: string };
      return club.name?.trim() && club.address?.trim()
        ? { label: 'Eingerichtet' }
        : { label: 'Angaben fehlen', warning: true };
    });
    void check('/admin/legal-texts', 'legal', (data) => {
      const documents = (
        data as { documents: { adopted: unknown; updateAvailable: boolean }[] }
      ).documents;
      const missing = documents.filter(
        (item) => !item.adopted || item.updateAvailable,
      ).length;
      return missing
        ? { label: missing + ' Texte prüfen', warning: true }
        : { label: 'Eingerichtet' };
    });
    if (eventId)
      void check(
        '/admin/events/' + encodeURIComponent(eventId),
        'setup',
        (data) => {
          const event = data as { status: string };
          return {
            label:
              event.status === 'draft'
                ? 'Entwurf'
                : event.status === 'archived'
                  ? 'Archiviert'
                  : 'Eingerichtet',
          };
        },
      );
    return () => controller.abort();
  }, [eventId]);
  const status = (id: string): State => {
    if (checks[id]) return checks[id];
    if (['registration', 'participant', 'payments'].includes(id)) {
      if (error) return { label: 'Nicht geladen' };
      if (!loaded) return { label: 'Wird geprüft …' };
      if (id === 'payments')
        return {
          label:
            [
              config.payments.bankTransfer,
              config.payments.onSite,
              config.payments.onlineEnabled,
            ].filter(Boolean).length + ' aktiv',
        };
      return { label: 'Eingerichtet' };
    }
    return { label: 'Prüfung offen' };
  };
  const available = settingsSections.filter(
    (section) => section.id !== 'modules' || canManageModules,
  );
  const custom: SettingEntry[] = loaded
    ? config.customFields.map((field) => ({
        id: 'custom-' + field.key,
        section: 'registration',
        label: field.label.de || field.key,
        keywords: [field.label.en, field.key, 'Eigene Felder'],
      }))
    : [];
  const results = [...settingsIndex, ...custom].filter(
    (entry) =>
      available.some((section) => section.id === entry.section) &&
      matchesSetting(entry, query),
  );
  const attention = available.filter((section) => status(section.id).warning);
  return (
    <div className="nb-app-stack nb-settings-overview">
      <AppTextInput
        label="Einstellungen durchsuchen"
        type="search"
        value={query}
        placeholder="Einstellung suchen: Kasse, Druck, Bestätigungsdauer …"
        onChange={(event) => setQuery(event.target.value)}
      />
      {query.trim() ? (
        <section
          aria-label="Gefundene Einstellungen"
          className="nb-settings-results"
        >
          <p role="status" className="nb-settings-results-count">
            {results.length} Einstellungen gefunden
          </p>
          <div className="nb-settings-rows">
            {results.map((entry) => (
              <AppButton
                type="button"
                className="nb-app-settings-card"
                key={entry.id}
                onClick={() => onOpen(entry.section, entry.label)}
              >
                <span className="nb-app-settings-card-text">
                  <strong>{entry.label}</strong>
                  <small>
                    {
                      settingsSections.find(
                        (section) => section.id === entry.section,
                      )?.title
                    }
                  </small>
                </span>
                <span aria-hidden="true">›</span>
              </AppButton>
            ))}
          </div>
        </section>
      ) : (
        <>
          {attention.length > 0 && (
            <AppNotice tone="warning">
              <strong>
                {attention.length} Bereiche brauchen Aufmerksamkeit
              </strong>
              <span>
                {' '}
                · {attention.map((section) => section.title).join(' · ')}
              </span>
            </AppNotice>
          )}
          <div className="nb-settings-groups">
            {settingsGroups.map((group, index) => (
              <AppSection
                key={group.title}
                title={group.title}
                description={
                  index === 5 && !canManageModules
                    ? 'App-Adresse und gemeinsame Sicherheit verwalten.'
                    : group.description
                }
              >
                {compact ? (
                  <ul className="nb-mrows nb-mgroup">
                    {available
                      .filter((section) => section.group === index)
                      .map((section) => (
                        <MobileRow
                          key={section.id}
                          title={section.title}
                          openLabel={section.title}
                          detail={
                            <>
                              {status(section.id).label} · {section.description}
                            </>
                          }
                          value={
                            <MobileGlyph
                              name="chevron"
                              className="nb-mrow-chevron"
                            />
                          }
                          onOpen={() => onOpen(section.id)}
                        />
                      ))}
                  </ul>
                ) : (
                  <div className="nb-settings-rows">
                    {available
                      .filter((section) => section.group === index)
                      .map((section) => {
                        const state = status(section.id);
                        return (
                          <AppButton
                            key={section.id}
                            type="button"
                            className="nb-app-settings-card"
                            aria-label={section.title}
                            onClick={() => onOpen(section.id)}
                          >
                            <span className="nb-app-settings-card-text">
                              <strong>{section.title}</strong>
                              <small>{section.description}</small>
                            </span>
                            <AppStatusPill
                              status={state.warning ? 'vor' : 'offen'}
                            >
                              {state.label}
                            </AppStatusPill>
                            <span
                              className="nb-app-settings-card-arrow"
                              aria-hidden="true"
                            >
                              ›
                            </span>
                          </AppButton>
                        );
                      })}
                  </div>
                )}
              </AppSection>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
