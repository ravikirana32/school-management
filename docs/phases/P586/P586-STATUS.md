# P586 — Tenant RLS context alignment

**Status: DELIVERED; focused restricted-role verification passed. Phase 1 is complete (2026-11-29).**

## Finding

Runtime inspection of a disposable database with the current migration chain found four tables with RLS enabled and forced but policy expressions that read `app.organization_id` / `app.school_id`. The API context helper writes `app.current_organization_id` / `app.current_school_id`, so these policies hid scoped rows from normal application requests. P586 replaces those four policy expressions with the helper's actual transaction-local selectors.

## Changes

- `backend/api/prisma/migrations/20261128100000_p586_tenant_rls_context_alignment/migration.sql`
- `backend/api/prisma/tests/p586-tenant-rls-context-acceptance.sql`

## Verification

Applied the 163 migration SQL files present before P586 to the disposable `phase1_tenant_acceptance` database. Created a separate login role with `NOSUPERUSER`, `NOBYPASSRLS`, no table ownership, and ordinary CRUD grants. Loaded fixtures for two organizations and three schools. The P586 SQL acceptance test passed as that role, verifying:

- the test role cannot be a superuser, bypass RLS, or own the protected table;
- missing tenant context returns no protected rows;
- the matching school can read and update its own policy row;
- another school and organization remain invisible, and cross-school updates affect zero rows;
- a cross-organization insert is rejected by RLS;
- all four corrected catalog policies reference both current tenant selectors in `USING` and `WITH CHECK`.

`prisma validate` and `git diff --check` passed.

## Follow-up coverage

P587 added forced RLS policies to the previously uncovered tenant tables. P588 added a dedicated append-only identity, tenant, and platform policy for `AuditLog`, resolving the final tenant-table RLS coverage gap. Updated P586–P589 restricted-role acceptance and P590 membership/role/session revocation checks passed. The Phase 1 completion record is in `docs/phases/P589/P589-STATUS.md`.
