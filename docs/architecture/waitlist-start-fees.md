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

## Migration integration gate

0058 is deliberately **not registered in the migration journal** in this slice.
The code requires its schema/functions; this commit is not independently
deployable against a database at 0056.

The lifecycle dependency reviewed was exact commit
`abb0c5f` (PR #252), whose migration is `0057_event_completion.sql`.
It extends the event status constraint with `completed`; no lifecycle code or
PR state was changed here. The draft 0058 snapshot is based on that exact 0057
snapshot (`ea87e27a-aaed-484b-a724-0bac1bd17d3f`) plus the deferral column,
not on 0056. It is an integration artifact, not proof that #252 has landed.

After lifecycle lands:

1. Integrate the landed lifecycle commit and confirm 0057's SQL, snapshot and
   journal entry match the reviewed dependency. Resolve any intervening schema
   changes before enabling 0058.
2. Regenerate/verify the combined 0058 snapshot against the actual merged schema.
   Its parent must be the landed 0057 snapshot. Register 0058 at journal index
   **58**, after 0057 at **57**, with a timestamp later than 0057's
   `1796108400000`. Preserve the order **0056 → 0057 → 0058**.
3. On an isolated disposable database, test both a fresh migration chain and an
   upgrade containing mixed groups, custom status keys, all-waiting invoices,
   partial/full payments, cancelled invoices and tenant separation. Run
   `payment-completion.integration.test.ts` and
   `registration-submit-response.integration.test.ts` with that database.
4. Verify the backfill changes invoice amounts/status only, leaves ledger rows
   byte-for-byte unchanged, and handles repeated migration startup safely.
5. Run full typecheck, lint, test/build gates and a real browser/DB payment and
   promotion walkthrough before publishing/releasing.

The backfill marks currently waitlisted entries only. It does not infer a past
waitlist history for entries already withdrawn/rejected at upgrade time. Review
those historic cases explicitly rather than inventing fee/refund history.

No migration or database verification was performed in this resource-constrained
lane. The database regressions are added but remain unexecuted. Do not apply,
publish or deploy this slice until these gates are met.
