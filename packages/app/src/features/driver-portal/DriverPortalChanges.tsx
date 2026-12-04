import { DriverPortalChangeRequests } from './DriverPortalChangeRequests.js';
import { useState } from 'react';
import {
  changeRightKeys,
  parseChangeValue,
  BLOOD_GROUPS,
  type ChangeRightKey,
  type ChangeValue,
} from '@nennbox/contracts';
import {
  Banner,
  Button,
  Dialog,
  Field,
  FormSection,
  SelectField,
  Textarea,
} from '@nennbox/ui';
import type {
  Entry,
  View,
  PortalChanges,
  PortalChangeActions,
} from './driverPortalTypes.js';
import {
  isHealthField,
  numericFields,
  portalFieldLabels,
} from './portalChangeFields.js';

const rightLabels = {
  free: 'Frei änderbar',
  approval: 'Freigabe nötig',
  locked: 'Gesperrt',
};

export function DriverPortalChanges({
  entry,
  view,
  working,
  actions,
}: {
  entry: Entry;
  view: View;
  working: boolean;
  actions: PortalChangeActions;
}) {
  const [draft, setDraft] = useState<PortalChanges>({});
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const fields = changeRightKeys.filter(
    (key) =>
      view.changeRights?.[key] &&
      Object.hasOwn(entry.values ?? {}, key) &&
      (!isHealthField(key) || view.healthConsent === true),
  );
  const changes = Object.fromEntries(
    Object.entries(draft).filter(
      ([key, value]) =>
        fields.includes(key as ChangeRightKey) &&
        view.changeRights?.[key as ChangeRightKey] !== 'locked' &&
        JSON.stringify(value) !==
          JSON.stringify(entry.values?.[key as ChangeRightKey]),
    ),
  ) as PortalChanges;
  const requests = (view.changes ?? []).filter(
    (change) =>
      change.entryId === entry.id &&
      (!isHealthField(change.fieldKey) || view.healthConsent === true),
  );
  const editable = entry.statusCategory !== 'withdrawn';
  const update = (key: ChangeRightKey, value: ChangeValue) =>
    setDraft((previous) => ({ ...previous, [key]: value }));
  return (
    <>
      {fields.length > 0 && (
        <FormSection
          title={editable ? 'Angaben korrigieren' : 'Deine Angaben'}
          variant="registration"
          description="Frei änderbare Angaben gelten sofort. Bei Freigabe nötig entscheidet das Nennbüro; bis dahin gilt der bisherige Wert."
        >
          <form
            className="driver-portal-correction"
            onSubmit={(event) => {
              event.preventDefault();
              if (working || !editable || !Object.keys(changes).length) return;
              const invalid = Object.entries(changes).find(
                ([key, value]) =>
                  !parseChangeValue(key as ChangeRightKey, value).ok,
              );
              if (invalid) {
                setError(
                  `Bitte prüfe das Feld ${portalFieldLabels[invalid[0] as ChangeRightKey]}.`,
                );
                return;
              }
              setError('');
              void actions.save(entry.id, changes).then((saved) => {
                if (saved) setDraft({});
              });
            }}
          >
            {fields.map((key) => {
              const right = view.changeRights![key]!;
              const disabled = working || !editable || right === 'locked';
              const value =
                draft[key] === undefined
                  ? (entry.values?.[key] ?? null)
                  : draft[key]!;
              const label = portalFieldLabels[key];
              const props = {
                disabled,
                readOnly: right === 'locked',
                hint:
                  right === 'approval'
                    ? 'Das Nennbüro prüft deine Änderung.'
                    : right === 'locked'
                      ? 'Bitte wende dich für Änderungen an das Nennbüro.'
                      : 'Wird direkt gespeichert.',
              };
              return (
                <div key={key} className="driver-portal-change-field">
                  <span className="driver-portal-right" data-right={right}>
                    {rightLabels[right]}
                  </span>
                  {key === 'emergencyContact' ? (
                    <fieldset disabled={disabled}>
                      <legend>{label}</legend>
                      <Field
                        label="Name Notfallkontakt"
                        value={
                          typeof value === 'object' && value
                            ? (value.name ?? '')
                            : ''
                        }
                        onChange={(event) =>
                          update(key, {
                            name: event.target.value || null,
                            phone:
                              typeof value === 'object' && value
                                ? value.phone
                                : null,
                          })
                        }
                      />
                      <Field
                        label="Telefon Notfallkontakt"
                        type="tel"
                        value={
                          typeof value === 'object' && value
                            ? (value.phone ?? '')
                            : ''
                        }
                        onChange={(event) =>
                          update(key, {
                            phone: event.target.value || null,
                            name:
                              typeof value === 'object' && value
                                ? value.name
                                : null,
                          })
                        }
                      />
                      <small>{props.hint}</small>
                    </fieldset>
                  ) : key === 'bloodGroup' ? (
                    <SelectField
                      label={label}
                      disabled={disabled}
                      value={String(value ?? '')}
                      onChange={(event) =>
                        update(key, event.target.value || null)
                      }
                    >
                      <option value="">Keine Angabe</option>
                      {BLOOD_GROUPS.map((group) => (
                        <option key={group} value={group}>
                          {group}
                        </option>
                      ))}
                    </SelectField>
                  ) : key === 'history' ? (
                    <Textarea
                      label={label}
                      {...props}
                      value={String(value ?? '')}
                      onChange={(event) =>
                        update(key, event.target.value || null)
                      }
                    />
                  ) : (
                    <Field
                      label={label}
                      {...props}
                      value={String(value ?? '')}
                      type={
                        numericFields.has(key)
                          ? 'number'
                          : key === 'dateOfBirth'
                            ? 'date'
                            : key === 'phone'
                              ? 'tel'
                              : 'text'
                      }
                      onChange={(event) =>
                        update(
                          key,
                          event.target.value === ''
                            ? null
                            : numericFields.has(key)
                              ? Number(event.target.value)
                              : event.target.value,
                        )
                      }
                    />
                  )}
                </div>
              );
            })}
            {error && <Banner tone="error">{error}</Banner>}
            {editable &&
              fields.some((key) => view.changeRights?.[key] !== 'locked') && (
                <Button
                  type="submit"
                  disabled={working || !Object.keys(changes).length}
                >
                  Änderungen speichern
                </Button>
              )}
          </form>
        </FormSection>
      )}
      <DriverPortalChangeRequests
        requests={requests}
        working={working}
        withdraw={(id) => actions.withdraw(entry.id, id)}
      />
      <section aria-label="Gesundheitsdaten">
        <h3>Gesundheitsdaten</h3>
        <p>
          {view.healthConsent === true
            ? 'Blutgruppe und Notfallkontakt werden mit deiner Einwilligung gespeichert. Du kannst diese Daten jederzeit löschen, auch bei gesperrten Feldern oder einer zurückgezogenen Nennung.'
            : 'Ohne Einwilligung werden hier keine Gesundheitsdaten angezeigt oder zur Bearbeitung angeboten.'}
        </p>
        <Button
          variant="text"
          disabled={working}
          onClick={() => setConfirmDelete(true)}
        >
          Gesundheitsdaten löschen
        </Button>
      </section>
      <Dialog
        open={confirmDelete}
        title="Gesundheitsdaten wirklich löschen?"
        closeLabel="Schließen"
        onClose={() => setConfirmDelete(false)}
        actions={
          <>
            <Button
              variant="secondary"
              disabled={working}
              onClick={() => setConfirmDelete(false)}
            >
              Behalten
            </Button>
            <Button
              disabled={working}
              onClick={() => {
                void actions.deleteHealth(entry.id).then((deleted) => {
                  if (deleted) {
                    setDraft((previous) =>
                      Object.fromEntries(
                        Object.entries(previous).filter(
                          ([key]) => !isHealthField(key as ChangeRightKey),
                        ),
                      ),
                    );
                    setConfirmDelete(false);
                  }
                });
              }}
            >
              Ja, Gesundheitsdaten löschen
            </Button>
          </>
        }
      >
        <p>
          Blutgruppe und Notfallkontakt werden für alle Nennungen dieser
          Anmeldung gelöscht, auch aus der Änderungshistorie. Offene Anträge zu
          diesen Daten werden zurückgenommen. Die Nennungen bleiben bestehen.
        </p>
      </Dialog>
    </>
  );
}
