# P598 — Phase 7 HR, leave and payroll status

**Date:** 2026-12-02  
**Status:** Core application workflow implemented; restricted-role runtime acceptance passed.

## Delivered

- Added strict calendar-date validation, school-working-day leave counts, pending/approved overlap protection, requester identity, independent HR review, required rejection rationale, and audit events.
- Added tenant RLS enforcement for HR and payroll tables, and persisted payroll day counts and external settlement evidence.
- Payroll now uses integer minor-unit calculations, historical salary assignment windows, employment-date proration, approved unpaid-leave deductions, and school calendar working days.
- Payroll run approval enforces separation of duties and posts a balanced accrual journal. Recording settlement requires an external reference/date/note and posts the balancing payable/clearing journal; the application does not initiate a bank transfer.
- School Admin can manage salary structures and assignments, generate, approve and record settlement evidence. Staff Mobile exposes eligible linked payslips, proration details, and settlement reference.

## Verification

`accept:p598:live` passed against the disposable local PostgreSQL/Redis acceptance runtime with a restricted non-owner application database role. The runner also passed prerequisite Phase 3, Phase 5, and Phase 6 acceptance journeys. P598 covered invalid dates, workday leave, overlap rejection, self-review authorization, salary setup, joiner and unpaid-leave proration, self-approval rejection, balanced payroll accrual, linked payslip visibility, and refusal to mark payroll settled without required evidence.

Final local checks passed: all four payroll calculation unit tests; API, School Admin, and Staff Mobile TypeScript checks; Prisma schema validation; the P353 payroll verifier (30/30); and `git diff --check`.

## Explicit boundary

This is not a statutory payroll engine. The delivered calculation handles configured salary components and unpaid leave; it does not claim to calculate jurisdiction-specific PF/ESI/PT/TDS or other statutory obligations, overtime, arrears, advances, or retroactive correction/reversal runs. Payroll administrators and qualified local payroll professionals must validate statutory treatment and employment policy before production use. No live bank/provider disbursement or real employee payroll data was used in acceptance.
