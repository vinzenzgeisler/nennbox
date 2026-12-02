# Waitlist start fees

## Amount and money are separate

An entry on the waitlist has `start_fee_deferred = true`. An offer alone does
not clear the deferral. Transitioning to a participating category (`pending`
or `accepted`) clears it; rejection or withdrawal while waiting retains it.
Categories come from the entry's tenant-scoped, pinned workflow revision, not
from raw status keys.

The registration group's shared price snapshot remains the original quote.
The invoice contains only the collectible portion. For each class, subtract
deferred quantities and recompute using the snapshot's base price, subsequent
entry adjustment and already-applied early-bird discount. Scale any office
adjustment to the group total proportionally to those tariff amounts (round
once to integer cents). For an originally free tariff with a later nonzero
office adjustment, use participating quantities as the fallback weights.

Promotion recalculates the entire group, not a per-entry increment. Real net
receipts determine whether the recalculated invoice is open, partially paid or
paid. Existing receipts may exceed the new total: that is an overpayment to
review, not evidence that money has already been returned. A cancelled invoice
remains cancelled. A previously participating entry's subsequent cancellation
does not by itself waive its existing charge.

Neither status changes nor the migration insert, reverse or delete payment
ledger rows. A bank return is recorded only through an explicit actual-refund
receipt; online refunds still follow the existing policy/reservation machinery.
This implements fee deferral, not the broader cancellation/payment-reset UX.

Public all-waiting submissions get a zero invoice and no bank transfer
instructions. Online checkout refuses a zero/covered balance and ends obsolete
pending sessions. Office acceptance transitions also expire sessions whose
amount no longer matches the net group balance, serialized with checkout
creation by the invoice lock. An already completed payment or provider outage
requires reconciliation; it must not be relabelled as a successful expiry or a
refund.

## Integrated migration and verification

0058 is registered in the migration journal at index **58**, after the integrated
`0057_event_completion.sql` at index **57** (lifecycle PR #252). The snapshot's
`prevId` is the landed 0057 snapshot `ea87e27a-aaed-484b-a724-0bac1bd17d3f`.
The chain is **0056 → 0057 → 0058**; 0058's journal timestamp is later than
0057's `1796108400000`. Deploy the combined chain, not 0058 against 0056 alone.

The full disposable-PostgreSQL integration gate exercises the fresh migration
chain, waitlist submission responses, promotion, invoice recalculation and
payment completion. Review regressions additionally cover mixed/all-waiting
confirmation/export balances and office changes with a deleted stale snapshot.
The pre-push gate covers formatting, lint, types, boundaries and unit tests.

Confirmation data retains the original quote separately from the collectible
group total and unpaid invoice balance. PDF payment instructions and GiroCode use
only that unpaid balance and disappear at zero (including cancelled invoices).
CSV exports the collectible group total (derived from the quote with deferrals
excluded when no invoice exists), repeated for each entry in the group;
its header explicitly identifies this group amount, not a per-entry charge or
a sum to aggregate across rows. The original quote is not exported as a debt.

### Remaining release/upgrade gates

Before upgrading an existing deployment, rehearse on an isolated copy with
mixed groups, custom status keys, all-waiting invoices, partial/full receipts,
cancelled invoices and multiple tenants. Compare ledger rows byte-for-byte before
and after 0058, and repeat migration startup to verify journal idempotency.
The fresh-chain integration suite does not replace this historic-data rehearsal.
Perform the real payment/promotion browser walkthrough before release.

The backfill marks currently waitlisted entries only. It does not infer a past
waitlist history for entries already withdrawn/rejected at upgrade time. Review
those historic cases explicitly rather than inventing fee/refund history.
