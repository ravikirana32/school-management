# P588 — Append-only AuditLog RLS

**Status: DELIVERED; restricted-role PostgreSQL acceptance passed. Phase 1 is complete (2026-11-29).**

## Changes

- `backend/api/prisma/migrations/20261128120000_p588_audit_log_rls/migration.sql` enables and forces RLS on `AuditLog`.
- Audit reads are visible to the platform context, matching tenant scope, or the authenticated actor for identity events with no tenant scope.
- Audit inserts require platform context, a null-tenant authenticated identity context, or matching tenant scope. The API policy has no update or delete rule, making audit records append-only for the restricted role.
- Direct route audit writes now use the matching identity, tenant, or platform context. Authentication transactions set identity context for null-tenant lifecycle events.
- `backend/api/prisma/tests/p588-audit-log-rls-acceptance.sql` verifies restricted-role posture, fail-closed reads, tenant isolation, and denied updates/deletes.

## Verification

- Applied P588 to disposable `phase1_tenant_acceptance` as the local database owner; ran P588 acceptance as `phase1_api` (`NOSUPERUSER`, `NOBYPASSRLS`, non-owner): PASS.
- Reran P586 and P587 restricted-role SQL acceptance after P588: PASS.
- API typecheck and lint: PASS.
- API tests: 74 files / 382 tests passed.
- `git diff --check`: PASS.

## Phase 1 exit evidence

P589/P590 close the broader authorization and lifecycle gates with a seed-sourced role/action matrix, allowed/denied route checks, live membership/role/session revocation, worker and pooled-connection acceptance, and audit verification. See `docs/phases/P589/P589-STATUS.md`.
