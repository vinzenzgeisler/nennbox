import { useEffect, useRef, useState } from 'react';
import {
  defaultRegistrationFormConfig,
  mergeRegistrationFormConfig,
  RegistrationFormConfigSchema,
  RegistrationFormConfigPatchSchema,
  type RegistrationFormConfig,
  type RegistrationFormConfigPatch,
} from '@nennbox/contracts';
import { adminFetch } from '../../auth.js';
import { useEventScoped } from '../shell/SessionPermissions.js';

/** Only edited areas become overrides. Existing full copies remain explicit until reset. */
export function changedOverrides(
  patch: RegistrationFormConfigPatch,
  before: RegistrationFormConfig,
  after: RegistrationFormConfig,
): RegistrationFormConfigPatch {
  const next = { ...patch };
  for (const key of Object.keys(after) as (keyof RegistrationFormConfig)[]) {
    if (JSON.stringify(before[key]) === JSON.stringify(after[key])) continue;
    if (key === 'fields') {
      next.fields = { ...patch.fields };
      for (const field of Object.keys(
        after.fields,
      ) as (keyof typeof after.fields)[])
        if (before.fields[field].state !== after.fields[field].state)
          next.fields[field] = after.fields[field];
    } else if (key === 'branding') {
      next.branding = { ...patch.branding };
      for (const field of Object.keys(
        after.branding,
      ) as (keyof typeof after.branding)[])
        if (before.branding[field] !== after.branding[field])
          Object.assign(next.branding, { [field]: after.branding[field] });
    } else if (key === 'changeRights') {
      next.changeRights = { ...patch.changeRights };
      for (const field of Object.keys(
        after.changeRights,
      ) as (keyof typeof after.changeRights)[])
        if (before.changeRights[field] !== after.changeRights[field])
          next.changeRights[field] = after.changeRights[field];
    } else Object.assign(next, { [key]: after[key] });
  }
  return next;
}

type Loaded = {
  organization: RegistrationFormConfig;
  patch: RegistrationFormConfigPatch;
};
/**
 * Last loaded configuration per event. Settings pages that read the same resource paint it at once
 * and revalidate in the background (stale-while-revalidate), so switching pages does not start from
 * an empty frame (#456). Every save drops it; it never outlives the page session.
 */
const loadedConfigs = new Map<string, Loaded>();
export function invalidateRegistrationConfig() {
  loadedConfigs.clear();
}

export function useRegistrationConfig(eventId: string, requested = true) {
  const eventScoped = useEventScoped();
  const enabled = requested && (!eventScoped || !!eventId);
  // The first paint of a page revisited within the session comes from the cache.
  const [seed] = useState(() =>
    enabled ? loadedConfigs.get(eventId) : undefined,
  );
  const [organizationConfig, setOrganizationConfig] =
    useState<RegistrationFormConfig>(
      seed?.organization ?? defaultRegistrationFormConfig,
    );
  const [overrides, setOverrides] = useState<RegistrationFormConfigPatch>(
    seed?.patch ?? {},
  );
  const [savedOrganization, setSavedOrganization] =
    useState<RegistrationFormConfig>(
      seed?.organization ?? defaultRegistrationFormConfig,
    );
  const [savedOverrides, setSavedOverrides] =
    useState<RegistrationFormConfigPatch>(seed?.patch ?? {});
  const [loadedId, setLoadedId] = useState<string | null>(
    seed ? eventId : null,
  );
  /** What the page shows and what it was painted from, to tell later edits from stale data. */
  const edited = useRef<Loaded>({
    organization: organizationConfig,
    patch: overrides,
  });
  const painted = useRef<{ id: string; data: Loaded } | null>(
    seed ? { id: eventId, data: seed } : null,
  );
  useEffect(() => {
    edited.current = { organization: organizationConfig, patch: overrides };
  });
  const [failure, setFailure] = useState<{ id: string; text: string } | null>(
    null,
  );
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const cached =
      painted.current?.id === eventId ? painted.current.data : undefined;
    const load = async () => {
      let organization: RegistrationFormConfig;
      let patch: RegistrationFormConfigPatch = {};
      if (!eventId) {
        const org = await adminFetch(
          '/admin/organization/registration-form-config',
          {
            credentials: 'same-origin',
            cache: 'no-store',
          },
        );
        if (!org.ok)
          throw new Error(
            'Organisations-Einstellungen konnten nicht geladen werden.',
          );
        organization = RegistrationFormConfigSchema.parse(
          (await org.json()).config,
        );
      } else {
        const event = await adminFetch(
          `/admin/events/${encodeURIComponent(eventId)}/registration-form-config`,
          { credentials: 'same-origin', cache: 'no-store' },
        );
        if (!event.ok)
          throw new Error(
            'Veranstaltungs-Einstellungen konnten nicht geladen werden.',
          );
        // Never infer inheritance from equality: legacy full copies may contain intentional choices.
        const data = await event.json();
        organization = RegistrationFormConfigSchema.parse(data.inheritedConfig);
        RegistrationFormConfigSchema.parse(data.effectiveConfig);
        patch = RegistrationFormConfigPatchSchema.parse(data.config);
      }
      if (!active) return;
      loadedConfigs.set(eventId, { organization, patch });
      if (cached) {
        if (JSON.stringify({ organization, patch }) === JSON.stringify(cached))
          return;
        // A page painted from the cache keeps whatever the user has changed meanwhile.
        if (JSON.stringify(edited.current) !== JSON.stringify(cached)) return;
      }
      painted.current = { id: eventId, data: { organization, patch } };
      setOrganizationConfig(organization);
      setOverrides(patch);
      setSavedOrganization(organization);
      setSavedOverrides(patch);
      setLoadedId(eventId);
    };
    void load().catch((cause: unknown) => {
      if (active && !cached)
        setFailure({
          id: eventId,
          text:
            cause instanceof Error
              ? cause.message
              : 'Einstellungen konnten nicht geladen werden.',
        });
    });
    return () => {
      active = false;
    };
  }, [eventId, enabled]);
  return {
    organizationConfig,
    setOrganizationConfig,
    overrides,
    setOverrides,
    isDirty: (scope: 'organization' | 'event') =>
      JSON.stringify(
        scope === 'organization' ? organizationConfig : overrides,
      ) !==
      JSON.stringify(
        scope === 'organization' ? savedOrganization : savedOverrides,
      ),
    markSaved: (scope: 'organization' | 'event') => {
      invalidateRegistrationConfig();
      if (scope === 'organization') setSavedOrganization(organizationConfig);
      else setSavedOverrides(overrides);
    },
    discard: (scope: 'organization' | 'event') => {
      if (scope === 'organization') setOrganizationConfig(savedOrganization);
      else setOverrides(savedOverrides);
    },
    config: mergeRegistrationFormConfig(organizationConfig, overrides),
    loaded: loadedId === eventId,
    error:
      requested && eventScoped && !eventId
        ? 'Wähle zuerst eine Veranstaltung.'
        : failure?.id === eventId
          ? failure.text
          : '',
  };
}
