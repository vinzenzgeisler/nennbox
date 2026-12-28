import { FormGrid, FormWide } from '@nennbox/ui';
import { RegistrationTextarea } from './RegistrationTextarea.js';
import {
  useRegistrationFieldsLocale,
  Field,
} from '../../shared/registration-fields/index.js';
import type { RegistrationFormConfig } from '@nennbox/contracts';
import {
  fieldState,
  type VehicleEntry,
  type translations,
} from './RegistrationDomain.js';

type Words = (typeof translations)[keyof typeof translations];

/** Technical details of one vehicle, as far as the event asks for them. */
export function RegistrationVehicleDetailFields({
  config,
  vehicle,
  onChange,
  t,
}: {
  config: RegistrationFormConfig;
  vehicle: VehicleEntry;
  onChange: (patch: Partial<VehicleEntry>) => void;
  t: Words;
}) {
  const locale = useRegistrationFieldsLocale();
  const extraKeys = [
    'cylinders',
    'transponderNumber',
    'vehiclePassNumber',
    'owner',
    'history',
  ] as const;
  const state = (key: keyof RegistrationFormConfig['fields']) =>
    fieldState(config, key);
  const required = (key: keyof RegistrationFormConfig['fields']) =>
    state(key) === 'required';
  if (!extraKeys.some((key) => state(key) !== 'hidden')) return null;
  return (
    <details
      className="registration-extra"
      open={extraKeys.some(required) || undefined}
    >
      <summary>
        {locale === 'de' ? 'Weitere Fahrzeugangaben' : 'More vehicle details'}
      </summary>
      <FormGrid variant="registration">
        {state('cylinders') !== 'hidden' && (
          <Field
            label={t.cylinders}
            type="number"
            min="1"
            max="24"
            required={required('cylinders')}
            value={vehicle.cylinders}
            onChange={(event) => onChange({ cylinders: event.target.value })}
          />
        )}
        {(['transponderNumber', 'vehiclePassNumber'] as const).map(
          (key) =>
            state(key) !== 'hidden' && (
              <Field
                key={key}
                label={t[key]}
                required={required(key)}
                maxLength={100}
                value={vehicle[key]}
                onChange={(event) => onChange({ [key]: event.target.value })}
              />
            ),
        )}
        {state('owner') !== 'hidden' && (
          <Field
            label={t.owner}
            required={required('owner')}
            maxLength={200}
            value={vehicle.ownerName}
            onChange={(event) => onChange({ ownerName: event.target.value })}
          />
        )}
        {state('history') !== 'hidden' && (
          <FormWide>
            <RegistrationTextarea
              label={t.history}
              required={required('history')}
              maxLength={4000}
              value={vehicle.history}
              onChange={(event) => onChange({ history: event.target.value })}
            />
          </FormWide>
        )}
      </FormGrid>
    </details>
  );
}
