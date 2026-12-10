import { usePortalLocale } from './PortalLocale.js';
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
import { isHealthField, numericFields } from './portalChangeFields.js';

export function DriverPortalChanges({
  entry,
  view,
  working,
  actions,
  onUnlock,
}: {
  entry: Entry;
  view: View;
  working: boolean;
  actions: PortalChangeActions;
  onUnlock?: () => void;
}) {
  const { t } = usePortalLocale();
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
          title={editable ? t.correctDetails : t.yourDetails}
          variant="registration"
          description={t.correctionDescription}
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
                  t.checkField.replace(
                    '{field}',
                    t.fieldLabels[invalid[0] as ChangeRightKey],
                  ),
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
              const label = t.fieldLabels[key];
              const props = {
                disabled,
                readOnly: right === 'locked',
                hint:
                  right === 'approval'
                    ? t.approvalHint
                    : right === 'locked'
                      ? t.lockedHint
                      : t.freeHint,
              };
              return (
                <div key={key} className="driver-portal-change-field">
                  <span className="driver-portal-right" data-right={right}>
                    {t.rightLabels[right]}
                  </span>
                  {key === 'emergencyContact' ? (
                    <fieldset disabled={disabled}>
                      <legend>{label}</legend>
                      <Field
                        label={t.emergencyName}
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
                        label={t.emergencyPhone}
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
                      <option value="">{t.notGiven}</option>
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
                  {t.saveChanges}
                </Button>
              )}
          </form>
        </FormSection>
      )}
      {(view.lockedFields ?? []).length > 0 && (
        <FormSection
          title={t.protectedDetails}
          variant="registration"
          description={t.protectedDetailsHint}
        >
          <ul className="driver-portal-protected">
            {view.lockedFields!.map((key) => (
              <li key={key}>
                <span>{t.fieldLabels[key]}</span>
                <span aria-hidden="true">••••••</span>
              </li>
            ))}
          </ul>
          {onUnlock && (
            <Button variant="secondary" disabled={working} onClick={onUnlock}>
              {t.showProtected}
            </Button>
          )}
        </FormSection>
      )}
      <DriverPortalChangeRequests
        requests={requests}
        working={working}
        withdraw={(id) => actions.withdraw(entry.id, id)}
      />
      <section aria-label={t.healthData}>
        <h3>{t.healthData}</h3>
        <p>
          {view.healthConsent === true ? t.healthConsent : t.healthNoConsent}
        </p>
        <Button
          variant="text"
          disabled={working}
          onClick={() => setConfirmDelete(true)}
        >
          {t.deleteHealth}
        </Button>
      </section>
      <Dialog
        open={confirmDelete}
        title={t.deleteHealthTitle}
        closeLabel={t.close}
        onClose={() => setConfirmDelete(false)}
        actions={
          <>
            <Button
              variant="secondary"
              disabled={working}
              onClick={() => setConfirmDelete(false)}
            >
              {t.keep}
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
              {t.confirmDeleteHealth}
            </Button>
          </>
        }
      >
        <p>{t.deleteHealthDescription}</p>
      </Dialog>
    </>
  );
}
