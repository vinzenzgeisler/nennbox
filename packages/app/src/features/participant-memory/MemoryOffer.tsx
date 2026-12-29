import { useRef, useState } from 'react';
import type {
  ParticipantMemoryView,
  RegistrationDraft,
} from '@nennbox/contracts';
import {
  Button,
  ParticipantCard,
  ParticipantHeading,
  ParticipantMemoryFields,
  ParticipantMemoryGroup,
  ParticipantMemoryGrid,
  Stack,
} from '@nennbox/ui';
import { memoryJson } from './memoryApi.js';
import { memoryLabels, safeMemoryFields } from './memoryLabels.js';
import { memoryDraft, type MemoryTaken } from './memoryDraft.js';
import { memoryCopy } from './memory-copy.js';

export function MemoryOffer({
  view,
  locale,
  eventSlug,
  entryId,
  selectedVehicle,
  onUse,
  onSkip,
}: {
  view: ParticipantMemoryView;
  locale: 'de' | 'en';
  eventSlug: string;
  entryId?: string | undefined;
  selectedVehicle?: string | undefined;
  onUse: (draft: RegistrationDraft) => void;
  onSkip: () => void;
}) {
  const de = locale === 'de';
  const copy = memoryCopy[locale].messages;
  const preview = useRef<HTMLSpanElement>(null);
  const offer = view.offer;
  const driver = safeMemoryFields(offer?.driver ?? []);
  const vehicles = selectedVehicle
    ? (offer?.vehicles.filter((vehicle) => vehicle.id === selectedVehicle) ??
      [])
    : (offer?.vehicles.slice(0, 8) ?? []);
  const [selected, setSelected] = useState<Set<string>>(
    () =>
      new Set([
        ...driver.map((field) => `driver:${field.key}`),
        ...vehicles
          .filter(
            (vehicle) => !selectedVehicle || vehicle.id === selectedVehicle,
          )
          .flatMap((vehicle) =>
            safeMemoryFields(vehicle.fields).map(
              (field) => `vehicle:${vehicle.id}:${field.key}`,
            ),
          ),
      ]),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [done, setDone] = useState(false);
  if (!offer) return null;
  const toggle = (id: string, value: boolean) =>
    setSelected((old) => {
      const next = new Set(old);
      if (value) next.add(id);
      else next.delete(id);
      return next;
    });
  const items = (fields: typeof driver, prefix: string) =>
    fields.map((field) => ({
      id: `${prefix}:${field.key}`,
      label: memoryLabels[field.key]![de ? 0 : 1],
      preview: field.preview,
      selected: selected.has(`${prefix}:${field.key}`),
    }));
  const take = async () => {
    if (busy || !selected.size) return;
    setBusy(true);
    setError(false);
    try {
      const driverKeys = driver
        .filter((field) => selected.has(`driver:${field.key}`))
        .map((field) => field.key);
      const vehicleKeys = vehicles
        .map((vehicle) => ({
          id: vehicle.id,
          fields: safeMemoryFields(vehicle.fields)
            .filter((field) =>
              selected.has(`vehicle:${vehicle.id}:${field.key}`),
            )
            .map((field) => field.key),
        }))
        .filter((vehicle) => vehicle.fields.length);
      const documents = entryId
        ? offer.documents
            .filter((document) => selected.has(`document:${document.id}`))
            .map((document) => ({ id: document.id, entryId }))
        : [];
      const taken = (await memoryJson('/take', {
        eventSlug,
        driver: driverKeys,
        vehicles: vehicleKeys,
        documents,
      })) as MemoryTaken;
      if (driverKeys.length || vehicleKeys.length) onUse(memoryDraft(taken));
      else setDone(true);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Stack gap={6}>
      <ParticipantHeading
        title={
          de
            ? `Daten von ${offer.source.eventName} übernehmen?`
            : `Reuse details from ${offer.source.eventName}?`
        }
      />
      <ParticipantMemoryGrid>
        <ParticipantCard
          title={de ? 'Deine E-Mail ist bestätigt' : 'Your email is verified'}
        >
          <Stack gap={4}>
            <p>
              {de
                ? 'Du entscheidest, welche eigenen Angaben du für diese Nennung übernimmst. Andere Vereine haben darauf keinen Zugriff.'
                : 'You decide which of your own details to reuse for this entry. Other clubs have no access.'}
            </p>
            <p>
              {de
                ? 'Keine automatische Übernahme. Prüfe jede Angabe vor dem Absenden. Gesundheitsdaten und Angaben anderer Personen werden nicht übernommen; Beifahrer bitte direkt eingeben.'
                : 'Nothing is copied automatically. Check each detail before submitting. Health data and other people’s details are not copied; enter passengers yourself.'}
            </p>
            <Button
              disabled={busy}
              onClick={() => {
                preview.current?.focus();
                preview.current?.scrollIntoView({
                  behavior: 'smooth',
                  block: 'start',
                });
              }}
            >
              {de ? 'Vorschau ansehen' : 'View preview'}
            </Button>
            <Button variant="secondary" disabled={busy} onClick={onSkip}>
              {de ? 'Ohne Übernahme fortfahren' : 'Continue without reuse'}
            </Button>
          </Stack>
        </ParticipantCard>
        <ParticipantCard
          title={
            <span ref={preview} tabIndex={-1}>
              {de ? 'Angaben einzeln prüfen' : 'Review each detail'}
            </span>
          }
        >
          <Stack gap={4}>
            {(
              [
                [copy.name, ['firstName', 'lastName', 'dateOfBirth']],
                [copy.address, ['street', 'postalCode', 'city', 'country']],
                [copy.phone, ['phone']],
                [copy.licence, ['licenseNumber']],
              ] as const
            ).map(([label, keys]) => (
              <ParticipantMemoryGroup
                key={label}
                label={label}
                detailsLabel={copy.details}
                items={items(
                  driver.filter((field) =>
                    (keys as readonly string[]).includes(field.key),
                  ),
                  'driver',
                )}
                disabled={busy}
                onToggle={toggle}
              />
            ))}
            {vehicles.map((vehicle) => (
              <Stack key={vehicle.id} gap={3}>
                <ParticipantMemoryGroup
                  label={`${copy.vehicle}: ${vehicle.label}`}
                  detailsLabel={copy.details}
                  items={items(
                    safeMemoryFields(vehicle.fields),
                    `vehicle:${vehicle.id}`,
                  )}
                  disabled={busy}
                  onToggle={toggle}
                />
              </Stack>
            ))}
            {offer.documents.length > 0 &&
              (entryId ? (
                <Stack gap={3}>
                  <h3>{de ? 'Gültige Unterlagen' : 'Valid documents'}</h3>
                  <p>
                    {de
                      ? 'Ausgewählte Unterlagen werden an deine bestätigte Zielnennung dieser Veranstaltung angehängt und erneut geprüft.'
                      : 'Selected documents will be attached to your confirmed target entry for this event and reviewed again.'}
                  </p>
                  <ParticipantMemoryFields
                    items={offer.documents.map((document) => ({
                      id: `document:${document.id}`,
                      label: document.typeName,
                      preview: `${document.fileName} · ${de ? 'Gültig bis' : 'Valid until'} ${document.validUntil}`,
                      selected: selected.has(`document:${document.id}`),
                    }))}
                    disabled={busy}
                    onToggle={toggle}
                  />
                </Stack>
              ) : (
                <p>
                  {de
                    ? 'Gültige Unterlagen können nach Bestätigung deiner Zielnennung übernommen werden. Hier werden noch keine Dateien angehängt.'
                    : 'Valid documents can be reused after your target entry is confirmed. No files are attached here.'}
                </p>
              ))}
            {error && (
              <p role="alert">
                {de
                  ? 'Die Übernahme ist derzeit nicht möglich. Deine Auswahl bleibt erhalten. Bitte versuche es erneut oder fahre ohne Übernahme fort.'
                  : 'Reuse is currently unavailable. Your selection is preserved. Please retry or continue without reuse.'}
              </p>
            )}
            {done ? (
              <p role="status">
                {de
                  ? 'Ausgewählte Unterlagen übernommen. Sie werden erneut geprüft.'
                  : 'Selected documents attached. They will be reviewed again.'}
              </p>
            ) : (
              <Button
                disabled={busy || selected.size === 0}
                onClick={() => void take()}
              >
                {de
                  ? 'Ausgewählte Angaben übernehmen'
                  : 'Reuse selected details'}
              </Button>
            )}
          </Stack>
        </ParticipantCard>
      </ParticipantMemoryGrid>
    </Stack>
  );
}
