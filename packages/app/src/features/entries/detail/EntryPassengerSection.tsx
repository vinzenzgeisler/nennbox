import {
  AppSection,
  AppStatusPill,
  DetailNote,
  FieldGrid,
  FieldItem,
  FieldValue,
} from '@nennbox/ui';
import type { EntryResponse as Entry } from '@nennbox/contracts';
import { detectAuthLocale } from '../../signin/signin-copy.js';
import {
  countryName,
  formatBirthDate,
  formatDateTime,
} from './entryDetailModel.js';
import { passengerCopy } from './passenger-copy.js';

type Passenger = NonNullable<NonNullable<Entry['adminDetails']>['passenger']>;
type SpareVehicle = NonNullable<
  NonNullable<Entry['adminDetails']>['spareVehicle']
>;
type Locale = 'de' | 'en';

/** Personal data is completed through the co-driver's link, not edited by the office. */
export function EntryPassengerSection({
  passenger,
  locale = detectAuthLocale(),
}: {
  passenger: Passenger | null;
  locale?: Locale;
}) {
  const t = passengerCopy[locale].messages;
  const value = (text: string | null | undefined) => (
    <FieldValue empty={t.notGiven}>{text}</FieldValue>
  );
  const completed = passenger?.status === 'completed';
  const invited = passenger?.status === 'invited';
  const timestamp = completed
    ? passenger?.completedAt
    : invited
      ? passenger?.linkExpiresAt
      : null;
  return (
    <AppSection title={t.title} appearance="card">
      {!passenger ? (
        <DetailNote>{t.empty}</DetailNote>
      ) : (
        <>
          <FieldGrid>
            <FieldItem label={t.name}>
              {value([passenger.firstName, passenger.lastName].join(' '))}
            </FieldItem>
            <FieldItem label={t.data}>
              <AppStatusPill
                status={completed ? 'zu' : invited ? 'vor' : 'offen'}
              >
                {completed ? t.completed : invited ? t.invited : t.pending}
              </AppStatusPill>
              {timestamp && (
                <DetailNote>
                  {invited ? t.expires : t.completedAt}{' '}
                  <time dateTime={timestamp}>{formatDateTime(timestamp)}</time>
                </DetailNote>
              )}
            </FieldItem>
            <FieldItem label={t.birthDate}>
              {value(formatBirthDate(passenger.dateOfBirth))}
            </FieldItem>
            <FieldItem label={t.country}>
              {value(countryName(passenger.country))}
            </FieldItem>
            <FieldItem label={t.email}>{value(passenger.email)}</FieldItem>
            <FieldItem label={t.phone}>{value(passenger.phone)}</FieldItem>
            <FieldItem label={t.address}>
              {value(
                [
                  passenger.street,
                  [passenger.postalCode, passenger.city]
                    .filter(Boolean)
                    .join(' '),
                ]
                  .filter(Boolean)
                  .join(', '),
              )}
            </FieldItem>
            <FieldItem label={t.emergency}>
              {value(
                [
                  passenger.emergencyContactName,
                  passenger.emergencyContactPhone,
                ]
                  .filter(Boolean)
                  .join(' · '),
              )}
            </FieldItem>
          </FieldGrid>
          {!completed && <DetailNote>{t.personalLink}</DetailNote>}
        </>
      )}
    </AppSection>
  );
}

/** A spare vehicle is part of this entry, not an entry of its own. */
export function EntrySpareVehicleSection({
  vehicle,
  locale = detectAuthLocale(),
}: {
  vehicle: SpareVehicle;
  locale?: Locale;
}) {
  const t = passengerCopy[locale].messages;
  return (
    <AppSection
      title={t.spareTitle}
      appearance="card"
      status={<AppStatusPill status="offen">{t.spare}</AppStatusPill>}
    >
      <FieldGrid>
        <FieldItem label={t.makeModel}>
          {[vehicle.make, vehicle.model].join(' ').trim()}
        </FieldItem>
        <FieldItem label={t.year}>
          <FieldValue empty={t.notGiven}>{vehicle.year}</FieldValue>
        </FieldItem>
        <FieldItem label={t.registration}>
          <FieldValue empty={t.notGiven}>{vehicle.registration}</FieldValue>
        </FieldItem>
      </FieldGrid>
    </AppSection>
  );
}

export function EntryPassengerBlocks({
  details,
}: {
  details: NonNullable<Entry['adminDetails']>;
}) {
  return (
    <>
      {details.spareVehicle && (
        <EntrySpareVehicleSection vehicle={details.spareVehicle} />
      )}
      <EntryPassengerSection passenger={details.passenger ?? null} />
    </>
  );
}
