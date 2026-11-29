# P587 — Forced RLS coverage for tenant tables

**Status: DELIVERED; restricted-role database verification passed. P588 completed tenant-table RLS coverage; Phase 1 is complete (2026-11-29).**

## Changes

- `backend/api/prisma/migrations/20261128110000_p587_tenant_rls_coverage/migration.sql` enables and forces RLS for tenant-scoped tables that previously had RLS disabled, using the organization and/or school columns present on each table.
- Tenant policies fail closed without scope and allow explicit platform context.
- Global `Role` rows are readable only in an authenticated identity or platform context; writes require platform or matching organization scope.
- `OrganizationInvitation` supports organization/school administration and one-time token-hash acceptance. Acceptance sets the hashed token selector only for the lookup and clears it before membership and role work.
- `AuditLog` was excluded because authentication events can be written before tenant context exists. P588 subsequently added a separate append-only policy for null-tenant identity events, tenant audit writes, and platform access.
- Organization setup and invitation acceptance now read pre-seeded system roles instead of creating global roles during tenant requests. `seed.ts` provisions organization roles and the teacher/accountant aliases used by invitation APIs.
- The tenant-context reset clears the invitation-token selector along with the tenant and worker selectors.

## Verification

On a disposable PostgreSQL database, applied the checked-in migrations present before P586/P587 and then applied the new migrations. Used a separate non-owner, non-superuser, `NOBYPASSRLS` login with ordinary CRUD grants.

- Post-P587 catalog: 238 tenant tables detected; this migration covered the 237 tables other than `AuditLog`. P588 then enabled and forced RLS on `AuditLog`, bringing coverage to 238 of 238.
- `p586-tenant-rls-context-acceptance.sql`: PASS for fail-closed context, matching-school visibility/update, cross-school and cross-organization denial, and corrected P586 policy expressions.
- `p587-tenant-rls-coverage-acceptance.sql`: PASS for all covered-table catalog checks, no-context row invisibility, shared-role identity access, token-specific invitation access, and organization-versus-school invitation visibility.
- P588 `p588-audit-log-rls-acceptance.sql`: PASS for forced RLS, tenant isolation, identity-scoped records, and append-only behavior.
- API typecheck and lint: PASS. API tests: 74 files / 382 tests passed. Prisma validation: PASS.
- `git diff --check`: PASS.

## Phase 1 exit evidence

Remaining authorization and runtime gates passed in P589/P590: seed-sourced 15-role by 80-action matrix, representative allow/deny HTTP route checks, membership/role/session revocation, worker boundaries, connection reuse, and append-only audit verification. See `docs/phases/P589/P589-STATUS.md`.
