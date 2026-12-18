export interface CashSession {
  payments: Array<{
    id: string;
    invoiceId: string;
    reference: string;
    method: string;
    amountCents: number;
    reversedCents?: number;
    occurredAt: string;
  }>;
  id: string;
  label: string;
  actor: string;
  openedAt: string;
  closedAt: string | null;
  openingCashCents: number;
  cashCents: number;
  cardCents: number;
  countedCashCents: number | null;
  differenceCents: number | null;
}
