import { FormGrid, FormWide } from '@nennbox/ui';
import { Checkbox, Field } from '../../shared/registration-fields/index.js';
import type { PassengerMode } from '@nennbox/contracts';
import type { VehicleEntry, translations } from './RegistrationDomain.js';

type Words = (typeof translations)[keyof typeof translations];

/** Optional co-driver and spare vehicle of one start entry, as far as class and event allow them. */
export function RegistrationVehicleExtras({
  vehicle,
  passengerMode,
  spareVehicle,
  onChange,
  t,
  passengerError,
}: {
  vehicle: VehicleEntry;
  passengerMode: PassengerMode;
  spareVehicle: boolean;
  onChange: (patch: Partial<VehicleEntry>) => void;
  t: Words;
  passengerError?: string;
}) {
  const passengerRequired = passengerMode === 'required';
  const passengerShown = passengerRequired || vehicle.passengerEnabled;
  return (
    <FormGrid variant="registration">
      {passengerMode !== 'none' && (
        <>
          <FormWide>
            {!passengerRequired && (
              <Checkbox
                label={t.addPassenger}
                checked={passengerShown}
                onChange={(event) =>
                  onChange({ passengerEnabled: event.target.checked })
                }
              />
            )}
            {passengerRequired && <p>{t.passengerRequired}</p>}
          </FormWide>
          {passengerShown && (
            <>
              <Field
                label={t.passengerFirstName}
                autoComplete="section-passenger given-name"
                required
                maxLength={100}
                value={vehicle.passengerFirstName}
                onChange={(event) =>
                  onChange({ passengerFirstName: event.target.value })
                }
              />
              <Field
                label={t.passengerLastName}
                autoComplete="section-passenger family-name"
                {...(passengerError ? { error: passengerError } : {})}
                required
                maxLength={100}
                value={vehicle.passengerLastName}
                onChange={(event) =>
                  onChange({ passengerLastName: event.target.value })
                }
              />
              <FormWide>
                <Field
                  label={t.passengerEmail}
                  autoComplete="section-passenger email"
                  type="email"
                  maxLength={254}
                  hint={t.passengerHint}
                  value={vehicle.passengerEmail}
                  onChange={(event) =>
                    onChange({ passengerEmail: event.target.value })
                  }
                />
              </FormWide>
            </>
          )}
        </>
      )}
      {spareVehicle && (
        <>
          <FormWide>
            <Checkbox
              label={t.addSpareVehicle}
              checked={vehicle.spareVehicleEnabled}
              onChange={(event) =>
                onChange({ spareVehicleEnabled: event.target.checked })
              }
            />
            <p>{t.spareVehicleHint}</p>
          </FormWide>
          {vehicle.spareVehicleEnabled && (
            <>
              <Field
                label={t.spareVehicleMake}
                required
                maxLength={100}
                value={vehicle.spareVehicleMake}
                onChange={(event) =>
                  onChange({ spareVehicleMake: event.target.value })
                }
              />
              <Field
                label={t.spareVehicleModel}
                required
                maxLength={100}
                value={vehicle.spareVehicleModel}
                onChange={(event) =>
                  onChange({ spareVehicleModel: event.target.value })
                }
              />
              <Field
                label={t.spareVehicleYear}
                type="number"
                min="1886"
                max="2200"
                value={vehicle.spareVehicleYear}
                onChange={(event) =>
                  onChange({ spareVehicleYear: event.target.value })
                }
              />
              <Field
                label={t.spareVehicleRegistration}
                maxLength={64}
                value={vehicle.spareVehicleRegistration}
                onChange={(event) =>
                  onChange({ spareVehicleRegistration: event.target.value })
                }
              />
            </>
          )}
        </>
      )}
    </FormGrid>
  );
}
