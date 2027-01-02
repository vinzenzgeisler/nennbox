/** Whole years between two ISO dates (UTC), as the registration's age check counts them. */
export function ageOn(dateOfBirth: string, onDate: string): number {
  const born = new Date(`${dateOfBirth}T00:00:00.000Z`);
  const on = new Date(`${onDate}T00:00:00.000Z`);
  let age = on.getUTCFullYear() - born.getUTCFullYear();
  if (
    on.getUTCMonth() < born.getUTCMonth() ||
    (on.getUTCMonth() === born.getUTCMonth() &&
      on.getUTCDate() < born.getUTCDate())
  )
    age--;
  return age;
}
