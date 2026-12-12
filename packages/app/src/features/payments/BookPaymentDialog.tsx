import { useState } from 'react';
import {
  AppSelect,
  AppTextInput,
  AppTextarea,
  FormDialog,
  useCompactTouch,
} from '@nennbox/ui';
import type { ActiveMethods } from '@nennbox/contracts';
import { formatAmountInput } from '../../format.js';
import { parseAmount, todayIso } from './paymentsModel.js';

export type BookInput = {
  amountCents: number | null;
  method: 'transfer' | 'cash' | 'card';
  reason: string;
  receivedOn: string;
};

/** Books a received payment: method, amount (also a part), day and a note for the books. */
export function BookPaymentDialog(props: DialogProps) {
  // Mounted only while open, so every opening starts from fresh values.
  return props.open ? <BookPaymentForm {...props} /> : null;
}

type DialogProps = {
  open: boolean;
  title: string;
  openCents: number;
  fixedAmount?: boolean;
  methods: ActiveMethods;
  busy: boolean;
  error?: string | undefined;
  onConfirm: (input: BookInput) => void;
  onClose: () => void;
};

function BookPaymentForm({
  open,
  title,
  openCents,
  fixedAmount,
  methods,
  busy,
  error,
  onConfirm,
  onClose,
}: DialogProps) {
  const compact = useCompactTouch();
  const options = [
    ...(methods.transfer ? [['transfer', 'Überweisung'] as const] : []),
    ...(methods.onsite
      ? ([
          ['cash', 'Bar vor Ort'],
          ['card', 'Karte vor Ort'],
        ] as const)
      : []),
  ];
  const [amount, setAmount] = useState(formatAmountInput(openCents));
  const [method, setMethod] = useState<BookInput['method']>(
    options[0]?.[0] ?? 'transfer',
  );
  const [reason, setReason] = useState('');
  const [receivedOn, setReceivedOn] = useState(todayIso());
  const cents = fixedAmount ? null : parseAmount(amount);
  const invalid =
    !reason.trim() ||
    options.length === 0 ||
    (!fixedAmount && (cents === null || cents > openCents));
  return (
    <FormDialog
      sheet={compact}
      open={open}
      title={title}
      cancelLabel="Abbrechen"
      closeLabel="Schließen"
      confirmLabel="Zahlung buchen"
      busy={busy}
      error={error}
      confirmDisabled={invalid}
      onConfirm={() =>
        onConfirm({
          amountCents: cents,
          method,
          reason: reason.trim(),
          receivedOn,
        })
      }
      onClose={onClose}
    >
      {options.length === 0 && (
        <p role="alert">
          Für diese Veranstaltung ist keine Zahlungsart zum Buchen aktiv.
        </p>
      )}
      <AppSelect
        label="Zahlungsart"
        value={method}
        onChange={(event) =>
          setMethod(event.target.value as BookInput['method'])
        }
      >
        {options.map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </AppSelect>
      {!fixedAmount && (
        <AppTextInput
          label="Betrag in Euro"
          inputMode="decimal"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          hint="Auch ein Teilbetrag ist möglich."
          {...(amount && (cents === null || cents > openCents)
            ? { 'aria-invalid': true }
            : {})}
        />
      )}
      {!fixedAmount && (
        <AppTextInput
          label="Eingegangen am"
          type="date"
          max={todayIso()}
          value={receivedOn}
          onChange={(event) => setReceivedOn(event.target.value)}
        />
      )}
      <AppTextarea
        label="Notiz für die Buchhaltung"
        value={reason}
        maxLength={1000}
        required
        onChange={(event) => setReason(event.target.value)}
      />
    </FormDialog>
  );
}
