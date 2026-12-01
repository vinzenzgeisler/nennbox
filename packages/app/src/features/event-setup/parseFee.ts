export function parseFee(value: string): number {
  const normalized = value.trim().replace(',', '.');
  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized))
    throw new Error(
      'Startgeld bitte als Betrag mit höchstens zwei Dezimalstellen eingeben.',
    );
  const amount = Number(normalized);
  if (!Number.isFinite(amount) || amount < 0)
    throw new Error('Startgeld muss mindestens 0 € betragen.');
  return amount;
}
