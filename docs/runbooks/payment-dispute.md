# Runbook: payment disputes (direct UPI)

Eventora never holds money: the customer pays the advance to the manager's own UPI ID, submits the
UTR and screenshot, the manager confirms or rejects (PRD §6). The platform decides nothing about
the money; admins arbitrate evidence and protect users. Work from admin > **Payment issues**
(`admin_payment_issues()`); resolve with `admin_resolve_dispute`. You need an aal2 session.

Always collect evidence from the app, not from chat messages: booking, payment row, proof, audit log.

## A. "I paid but my payment was rejected"

1. Open the dispute: note the booking, advance amount, UTR, rejection reason, timestamps.
2. Audit log (filter by booking): who rejected, when, the reason.
3. Ask the customer for the bank statement line (UTR, amount, date, payee UPI ID). Ask the manager
   to search the UTR in their own bank app.
4. Decide:
   - Money reached the manager (UTR and amount match): manager reverses the rejection or refunds
     it (UPI with refund UTR, or cash at the hall). Resolve once the customer confirms.
   - Money not received by the manager (wrong payee, wrong amount, failed or pending UPI): the
     manager is right. Resolve as "not received"; the customer takes it up with their bank.
   - Customer paid a payee UPI ID that is not the hall's: possible UPI-ID tampering. See section D.
5. Resolve with a note; both sides are notified.

## B. "Refund not received"

The customer tapped "not received" (dispute opened automatically) or the refund is overdue (7 days).

1. Check the refund row: status (`due`/`sent`/`received`/`disputed`), UTR or cash, timestamps.
2. Ask the manager for the refund UTR screenshot from their bank app; for cash, ask what date and
   who handed it over. Ask the customer to check the statement for that UTR and whether the
   refund UPI ID they gave is correct.
3. UPI sent and UTR matches the customer's statement: resolve as received. Wrong refund UPI ID:
   the customer fixes it and the manager resends (new UTR).
4. Manager unresponsive or cash disputed with no evidence: resolve in the customer's favour only if
   the manager cannot show proof; message the manager, set a deadline (48 h), then see section E.

## C. Manager not verifying payments (overdue)

The 15-minute job reminds the manager at half the review window and alerts admins after the full
window. Holds expire on their own, so the slot is not blocked indefinitely.

1. Check **Payment issues**: how many payments are stuck for this manager.
2. Contact the manager (by the contact details on their account). Common cause: notifications off.
3. If the customer genuinely paid, the manager confirms late (the booking can still be confirmed
   if the slot is free) or refunds. Never confirm a booking on the manager's behalf.
4. Repeated lapses: warn the manager in writing; if it continues, see section E.

## D. Fraud signals

Same UTR reused (blocked by the unique constraint, shows as a failed submit), screenshot that does
not match the UTR, the hall's UPI ID changed shortly before many payments (the alarm notifies
admins), payee name does not match the hall or manager (verification checklist item).

- Stop new payments: suspend the hall (`admin_set_hall_status(hall, 'suspended', note)`), then investigate.
- Disable a customer for fake proofs: Users > disable (they cannot book).

## E. When to suspend a hall

Suspend immediately (and notify the manager) when: the UPI ID was changed by someone other than
the manager (account takeover), a payee mismatch is confirmed, two or more verified customer
reports say they paid and were told "not received" with matching bank proof, a refund
dispute is unresolved after the 48 h deadline, or police/bank requests it. Existing confirmed
bookings stay valid; contact those customers directly. Lift the suspension with a note after the
manager proves control of the account (2FA reset) and the UPI payee name is re-verified.

## Evidence to keep

Export before resolving: booking id, payment and refund rows, UTRs, audit-log entries,
screenshots (private bucket, 5-minute signed URLs), dispute notes. Financial records are kept for
statutory periods even if the user deletes their account.
Record the decision and reason in the dispute resolution note: it is the audit trail.
