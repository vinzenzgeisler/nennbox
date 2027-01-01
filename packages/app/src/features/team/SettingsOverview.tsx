import { useEffect, useState } from 'react';
import {
  AppNotice,
  AppSettingsCard,
  AppSettingsList,
  AppSection,
  Skeleton,
  AppTextInput,
  AppStatusPill,
  MobileRow,
  MobileGlyph,
  useCompactTouch,
} from '@nennbox/ui';
import { adminFetch } from '../../auth.js';
import { ParticipantMemorySettingsSchema } from '@nennbox/contracts';
import {
  useEventScoped,
  useSessionPermission,
} from '../shell/SessionPermissions.js';
import { useRegistrationConfig } from '../registration/useRegistrationConfig.js';
import {
  settingsGroupsForScope,
  settingsIndex,
  settingsSectionOffered,
  settingEntryOffered,
  settingsSections,
  matchesSetting,
  type SettingsSection,
  type SettingEntry,
} from './settingsIndex.js';
import './settings-overview.css';

type State = { label: string; warning?: boolean };
/** Last status per event: revisiting the overview shows it at once instead of re-checking from blank (#456). */
const lastChecks = new Map<string, Record<string, State>>();
/** The first paint waits this long for the status checks, so the notice does not push the groups down. */
const SETTLE_MS = 400;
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
  const canManageMemory = useSessionPermission('organization:update');
  const eventScoped = useEventScoped();
  const [query, setQuery] = useState('');
  const { config, loaded, error } = useRegistrationConfig(eventId);
  const cacheKey = eventId + (canManageMemory ? ':memory' : '');
  const [checks, setChecks] = useState<Record<string, State>>(
    () => lastChecks.get(cacheKey) ?? {},
  );
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setWaited(true), SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, []);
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
        if (!controller.signal.aborted) remember(key, state);
      } catch {
        if (!controller.signal.aborted)
          remember(key, { label: 'Nicht geprüft' });
      }
    };
    const remember = (key: string, state: State) =>
      setChecks((current) => {
        const next = { ...current, [key]: state };
        lastChecks.set(cacheKey, next);
        return next;
      });
    if (!eventScoped) {
      void check('/admin/organization', 'club', (data) => {
        const club = data as { name?: string; address?: string };
        return club.name?.trim() && club.address?.trim()
          ? { label: 'Eingerichtet' }
          : { label: 'Angaben fehlen', warning: true };
      });
      void check('/admin/legal-texts', 'legal', (data) => {
        const documents = (
          data as {
            documents: { adopted: unknown; updateAvailable: boolean }[];
          }
        ).documents;
        const missing = documents.filter(
          (item) => !item.adopted || item.updateAvailable,
        ).length;
        return missing
          ? { label: missing + ' Texte prüfen', warning: true }
          : { label: 'Eingerichtet' };
      });
    }
    if (canManageMemory && !eventScoped)
      void check('/admin/participant-memory', 'memory', (data) => ({
        label: ParticipantMemorySettingsSchema.parse(data).enabled
          ? 'An'
          : 'Aus · Standard',
      }));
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
  }, [eventId, canManageMemory, cacheKey, eventScoped]);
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
    (section) =>
      (section.id !== 'modules' || canManageModules) &&
      (section.id !== 'memory' || canManageMemory) &&
      settingsSectionOffered(section.id, eventScoped),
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
      settingEntryOffered(entry, eventScoped) &&
      matchesSetting(entry, query),
  );
  const attention = available.filter((section) => status(section.id).warning);
  const expected = [
    ...(eventScoped ? [] : ['club', 'legal']),
    ...(canManageMemory && !eventScoped ? ['memory'] : []),
    ...(eventId ? ['setup'] : []),
  ];
  const settled =
    waited || ((loaded || error) && expected.every((key) => checks[key]));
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
          <p role="status" className="nb-app-settings-results-count">
            {results.length} Einstellungen gefunden
          </p>
          <AppSettingsList>
            {results.map((entry) => (
              <AppSettingsCard
                key={entry.id}
                title={entry.label}
                description={
                  settingsSections.find(
                    (section) => section.id === entry.section,
                  )?.title ?? ''
                }
                onClick={() => onOpen(entry.section, entry.label)}
              />
            ))}
          </AppSettingsList>
        </section>
      ) : !settled ? (
        <Skeleton
          label="Einstellungen werden geprüft …"
          layout="form"
          rows={8}
        />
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
            {settingsGroupsForScope(eventScoped, canManageModules).map(
              (group, index) =>
                available.some((section) => section.group === index) ? (
                  <AppSection
                    key={group.title}
                    title={group.title}
                    description={group.description}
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
                                  {status(section.id).label} ·{' '}
                                  {section.description}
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
                      <AppSettingsList>
                        {available
                          .filter((section) => section.group === index)
                          .map((section) => {
                            const state = status(section.id);
                            return (
                              <AppSettingsCard
                                key={section.id}
                                title={section.title}
                                description={section.description}
                                onClick={() => onOpen(section.id)}
                                status={
                                  <AppStatusPill
                                    status={state.warning ? 'vor' : 'offen'}
                                  >
                                    {state.label}
                                  </AppStatusPill>
                                }
                              />
                            );
                          })}
                      </AppSettingsList>
                    )}
                  </AppSection>
                ) : null,
            )}
          </div>
        </>
      )}
    </div>
  );
}
