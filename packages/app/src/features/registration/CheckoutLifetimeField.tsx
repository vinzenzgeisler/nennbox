import { useState } from 'react';
import { TextInput } from '@nennbox/ui';
import type { RegistrationFormConfig } from '@nennbox/contracts';

const DEFAULT_MINUTES = 60;
const MIN_MINUTES = 30;
const MAX_MINUTES = 1440;

/**
 * How long an opened online payment stays payable before the provider closes it
 * (30 to 1440 minutes, 60 by default). The field keeps what was typed; only a
 * valid number reaches the settings, and an empty field returns to the default.
 */
export function CheckoutLifetimeField({
  value,
  onChange,
}: {
  value: RegistrationFormConfig['payments']['checkoutLifetimeMinutes'];
  onChange: (minutes: number | undefined) => void;
}) {
  const [draft, setDraft] = useState(value === undefined ? '' : String(value));
  const typed = draft.trim();
  const minutes = /^\d{1,4}$/.test(typed) ? Number(typed) : null;
  const valid =
    typed === '' ||
    (minutes !== null && minutes >= MIN_MINUTES && minutes <= MAX_MINUTES);
  return (
    <TextInput
      label="Zahlungsfrist des Checkouts (Minuten)"
      inputMode="numeric"
      placeholder={String(DEFAULT_MINUTES)}
      value={draft}
      hint={`So lange bleibt ein geöffneter Zahlungsvorgang bezahlbar, danach schließt ihn Stripe. ${MIN_MINUTES} bis ${MAX_MINUTES} Minuten, leer bedeutet ${DEFAULT_MINUTES}.`}
      {...(valid
        ? {}
        : {
            error: `Bitte eine ganze Zahl von ${MIN_MINUTES} bis ${MAX_MINUTES} angeben.`,
          })}
      onChange={(event) => {
        setDraft(event.target.value);
        const next = event.target.value.trim();
        if (next === '') onChange(undefined);
        else if (/^\d{1,4}$/.test(next)) {
          const parsed = Number(next);
          if (parsed >= MIN_MINUTES && parsed <= MAX_MINUTES) onChange(parsed);
        }
      }}
    />
  );
}
