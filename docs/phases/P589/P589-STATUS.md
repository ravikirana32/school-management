# P589 — Phase 1 authorization, worker, and connection-reuse acceptance

**Status: COMPLETE — Phase 1 acceptance passed on 2026-11-29.**

## Changes

- Expanded P467 to a seeded-role 15-role by 80-action authorization matrix, covering 1,200 allow/deny decisions. Permission and role definitions now come from the same shared source used by `seed.ts`.
- Added helper-level revocation tests proving that membership, role-assignment, and permission changes are read on the next request.
- Added route-level tests for immediate school-membership and permission denial in school-config and student routes, plus session-revocation middleware coverage.
- Updated P586 to preserve platform-context access while aligning the four tenant policies with the actual tenant-context selectors.
- Changed the teacher-task notification scheduler to discover schools through platform context, then read and write each school's task, policy, staff, preference, and notification data through that school's tenant context.
- Added `backend/api/prisma/tests/p589-phase1-worker-pool-acceptance.sql` to verify transaction-local context reset on a reused connection and to check the worker-policy allowlists.

## Verification

- Full API suite: 388 tests across 77 files passed; production TypeScript build passed.
- P467 role-matrix verifier: 22/22; P469 route-authorization verifier: 18/18; P589 Phase 1 verifier: 10/10; P70 RLS contract verifier: 10/10.
- Restricted-role PostgreSQL acceptance passed for P586 (tenant and platform policy contexts), P587 (forced tenant RLS), P588 (append-only audit access), and P589 (transaction-local context reset and worker policy allowlists).
- P590 live acceptance passed with the restricted database role: actual membership suspension, role reassignment, and session revocation affected the next helper or authenticated HTTP request.
- Re-run P590 with `PHASE1_LIVE_DATABASE_URL=<restricted-role disposable DB URL> pnpm accept:p590:live`; the script creates and removes its own random fixtures.
- `git diff --check` passed.

## Phase 1 exit evidence

The 15-role by 80-action matrix is derived from the same definitions used by database seeding. Route tests exercise authorized and denied school-config/student access and session revocation. Live restricted-role checks cover tenant isolation, membership/role revocation, worker scope, connection reuse, and audit immutability. Audit route writes and append-only RLS were checked by the P589 static verifier and P588 live acceptance. No Phase 1 exit gate remains open.
