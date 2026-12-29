import { usePortalLocale } from './PortalLocale.js';
import { DriverPortalHealthDelete } from './DriverPortalHealthDelete.js';
import { DriverPortalProtectedFields } from './DriverPortalProtectedFields.js';
import { DriverPortalChangeRequests } from './DriverPortalChangeRequests.js';
import { useState } from 'react';
import {
  changeRightKeys,
  parseChangeValue,
  type ChangeRightKey,
  type ChangeValue,
} from '@nennbox/contracts';
import { Button, FormActions, FormGrid, FormSection } from '@nennbox/ui';
import {
  RegistrationFieldsProvider,
  REGISTRATION_VALIDATE_EVENT,
} from '../../shared/registration-fields/index.js';
import { DriverPortalChangeField } from './DriverPortalChangeField.js';
import type {
  Entry,
  View,
  PortalChanges,
  PortalChangeActions,
} from './driverPortalTypes.js';
import { isHealthField } from './portalChangeFields.js';
import { usePortalDistinctErrors } from './usePortalDistinctErrors.js';

export function DriverPortalChanges({
  entry,
  view,
  working,
  actions,
  onUnlock,
  healthRevision = 0,
  showHealthDelete = true,
  showRequests = true,
}: {
  entry: Entry;
  view: View;
  working: boolean;
  actions: PortalChangeActions;
  onUnlock?: () => void;
  healthRevision?: number;
  showHealthDelete?: boolean;
  showRequests?: boolean;
}) {
  const { t, locale } = usePortalLocale();
  const [draft, setDraft] = useState<PortalChanges>({});
  const [errors, setErrors] = useState<Partial<Record<ChangeRightKey, string>>>(
    {},
  );
  const [previousHealthRevision, setPreviousHealthRevision] =
    useState(healthRevision);
  if (previousHealthRevision !== healthRevision) {
    setPreviousHealthRevision(healthRevision);
    setDraft((previous) =>
      Object.fromEntries(
        Object.entries(previous).filter(
          ([key]) => !isHealthField(key as ChangeRightKey),
        ),
      ),
    );
  }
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
  const {
    liveErrors,
    distinctErrors,
    clearDistinctError,
    acceptDistinctResult,
  } = usePortalDistinctErrors(entry, draft, locale);
  const relevantChange = Object.keys(changes).some((key) =>
    ['firstName', 'lastName', 'phone', 'emergencyContact'].includes(key),
  );
  const update = (key: ChangeRightKey, value: ChangeValue) => {
    clearDistinctError(key, value);
    setErrors((previous) => {
      const next = { ...previous };
      delete next[key];
      return next;
    });
    setDraft((previous) => ({ ...previous, [key]: value }));
  };
  return (
    <RegistrationFieldsProvider locale={locale}>
      <div className="nb-public-form">
        {fields.length > 0 && (
          <FormSection
            title={editable ? t.correctDetails : t.yourDetails}
            variant="registration"
            description={t.correctionDescription}
          >
            <form
              className="driver-portal-correction"
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                event.currentTarget.dispatchEvent(
                  new Event(REGISTRATION_VALIDATE_EVENT),
                );
                if (working || !editable || !Object.keys(changes).length)
                  return;
                if (relevantChange && liveErrors.invalid) return;
                const invalid = Object.entries(changes).filter(
                  ([key, value]) =>
                    !parseChangeValue(key as ChangeRightKey, value).ok,
                );
                setErrors(
                  Object.fromEntries(
                    invalid.map(([key]) => [
                      key,
                      t.checkField.replace(
                        '{field}',
                        t.fieldLabels[key as ChangeRightKey],
                      ),
                    ]),
                  ),
                );
                if (invalid.length) return;
                void actions.save(entry.id, changes).then((saved) => {
                  if (acceptDistinctResult(saved)) setDraft({});
                });
              }}
            >
              <FormGrid variant="registration">
                {fields.map((key) => {
                  const right = view.changeRights![key]!;
                  return (
                    <div
                      key={key}
                      className={
                        ['country', 'emergencyContact', 'history'].includes(key)
                          ? 'nb-form-wide driver-portal-change-field'
                          : 'driver-portal-change-field'
                      }
                    >
                      <DriverPortalChangeField
                        fieldKey={key}
                        value={
                          draft[key] === undefined
                            ? (entry.values?.[key] ?? null)
                            : draft[key]!
                        }
                        right={right}
                        disabled={working || !editable || right === 'locked'}
                        error={errors[key]}
                        distinctErrors={distinctErrors}
                        relevantChange={relevantChange}
                        fields={fields}
                        update={update}
                      />
                    </div>
                  );
                })}
              </FormGrid>
              {editable &&
                fields.some((key) => view.changeRights?.[key] !== 'locked') && (
                  <FormActions>
                    <Button
                      type="submit"
                      disabled={working || !Object.keys(changes).length}
                    >
                      {t.saveChanges}
                    </Button>
                  </FormActions>
                )}
            </form>
          </FormSection>
        )}
        {showHealthDelete && (
          <DriverPortalHealthDelete
            entry={entry}
            view={view}
            working={working}
            actions={actions}
            onDeleted={() =>
              setDraft((previous) =>
                Object.fromEntries(
                  Object.entries(previous).filter(
                    ([key]) => !isHealthField(key as ChangeRightKey),
                  ),
                ),
              )
            }
          />
        )}
        <DriverPortalProtectedFields
          fields={view.lockedFields ?? []}
          working={working}
          onUnlock={onUnlock}
        />
        {showRequests && (
          <DriverPortalChangeRequests
            requests={requests}
            working={working}
            withdraw={(id) => actions.withdraw(entry.id, id)}
          />
        )}
      </div>
    </RegistrationFieldsProvider>
  );
}
