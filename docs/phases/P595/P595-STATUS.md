# P595 — Phase 6 Fees, Payments and Accounting Status

**Date:** 2026-12-02  
**Phase result:** Application implementation and restricted-role acceptance complete. A live Razorpay sandbox transaction and physical mobile-device acceptance remain external runtime checks.

## Delivered

- Parent fee history is tenant/guardian/consent scoped, cursor paginated, and includes invoice, installment, payment, allocation, and immutable receipt details.
- Parent can start an INR Razorpay hosted Payment Link checkout. The charge must have an issued invoice and positive balance; idempotency is required. Retries reuse the created link, while uncertain link creation is held for finance reconciliation. A second active link for the same fee is prevented.
- Razorpay webhook handling verifies HMAC-SHA256 over the raw request bytes, binds the event to a known payment link, rejects reused event IDs with changed payloads, and deduplicates valid replays. Unknown events are ignored safely. Amount, currency, and paid status are checked before posting.
- A verified payment updates the fee charge, invoice balance, and any installment allocations in one tenant transaction; posts a balanced journal; issues a numbered immutable receipt; and makes the receipt visible in Parent and Student finance history.
- Receipt issuance stores its number on the legacy payment record as well as the immutable receipt snapshot. P596 adds the previously missing database column and unique school receipt-number index.
- Refund request, independent approval, externally evidenced settlement, reversal journal, refund reconciliation, and parent-visible status continue to use the existing P126/P143/P149/P518 lifecycle. Razorpay refunds are not initiated automatically; the finance settlement path requires an external settlement reference and is audited.
- SaaS subscription billing remains separate from school-fee billing.

## Verification

- `accept:p595:live` passed against a disposable local PostgreSQL database with a restricted `NOBYPASSRLS` role. It covered fee approval and invoice issue; link creation and idempotent retry; forged-signature rejection; signed webhook payment; duplicate event replay; exact charge/invoice balances; a balanced journal; and Parent and Student visible receipts.
- Razorpay adapter unit tests passed: 3/3.
- API, Parent Mobile, and Student Mobile TypeScript checks passed. Prisma schema validation and `git diff --check` passed. Updated P515 payment-collection verifier passed: 45/45; updated P519 parent-finance verifier passed: 30/30.
- The parent app launches the hosted checkout URL and refreshes fee history on return. Student Mobile presents scoped fee/payment/receipt history.

## Provider setup and acceptance boundary

The acceptance runner stubs Razorpay's create-link API response and signs callback payloads with a test secret. It does not contact Razorpay. Configure `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` in the deployment secret store, apply migrations, configure the `payment_link.paid`, `payment_link.expired`, and `payment_link.cancelled` webhook events at Razorpay, then run one provider sandbox payment and refund/reconciliation walkthrough before production use. No live credential was present in this workspace, so external-provider delivery and native-device app-switch behavior are not claimed as runtime verified.

## Known operational boundary

Fee refunds remain staff initiated and settle against externally verified evidence/reference under the existing accounting workflow. Automated Razorpay refund initiation and `refund.processed` callbacks are not implemented. If automated gateway refunds are required, treat them as a separate provider integration item rather than recording a manual settlement as a Razorpay transaction.
