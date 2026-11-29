-- Run as the restricted phase1_api role after P588 on the disposable fixture DB.
BEGIN;

DO $$
DECLARE
  superuser_role BOOLEAN;
  bypass_role BOOLEAN;
BEGIN
  SELECT rolsuper, rolbypassrls INTO superuser_role, bypass_role
    FROM pg_roles WHERE rolname = current_user;
  IF superuser_role OR bypass_role THEN
    RAISE EXCEPTION 'P588 acceptance requires a non-superuser NOBYPASSRLS role';
  END IF;
  IF NOT (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid = 'public."AuditLog"'::regclass) THEN
    RAISE EXCEPTION 'AuditLog must have forced RLS';
  END IF;
END $$;

SELECT set_config('app.is_platform_admin', 'true', true);
INSERT INTO "AuditLog" (id, "actorUserId", "organizationId", "schoolId", action, "resourceType", outcome)
VALUES
  ('phase1-audit-org-a', 'phase1-user-a', 'phase1-org-a', 'phase1-school-a', 'phase1.test', 'Test', 'SUCCESS'),
  ('phase1-audit-org-b', 'phase1-user-b', 'phase1-org-b', 'phase1-school-b', 'phase1.test', 'Test', 'SUCCESS'),
  ('phase1-audit-identity', 'phase1-user-a', NULL, NULL, 'phase1.identity', 'Test', 'SUCCESS');

SELECT set_config('app.current_organization_id', '', true);
SELECT set_config('app.current_school_id', '', true);
SELECT set_config('app.current_user_id', '', true);
SELECT set_config('app.is_platform_admin', 'false', true);
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "AuditLog" WHERE id LIKE 'phase1-audit-%') THEN
    RAISE EXCEPTION 'AuditLog rows visible without context';
  END IF;
END $$;

SELECT set_config('app.current_user_id', 'phase1-user-a', true);
DO $$
BEGIN
  INSERT INTO "AuditLog" (id, "actorUserId", action, "resourceType", outcome)
  VALUES ('phase1-audit-identity-write', 'phase1-user-a', 'phase1.identity.write', 'Test', 'SUCCESS');
  IF EXISTS (SELECT 1 FROM "AuditLog" WHERE id LIKE 'phase1-audit-%' AND id NOT IN ('phase1-audit-identity', 'phase1-audit-identity-write')) THEN
    RAISE EXCEPTION 'Identity context exposed tenant audit rows';
  END IF;
  IF (SELECT count(*) FROM "AuditLog" WHERE id IN ('phase1-audit-identity', 'phase1-audit-identity-write')) <> 2 THEN
    RAISE EXCEPTION 'Identity context cannot read its own null-tenant audit event';
  END IF;
  BEGIN
    INSERT INTO "AuditLog" (id, "actorUserId", "organizationId", "schoolId", action, "resourceType", outcome)
    VALUES ('phase1-audit-forged', 'phase1-user-a', 'phase1-org-b', 'phase1-school-b', 'phase1.forged', 'Test', 'SUCCESS');
    RAISE EXCEPTION 'Identity context unexpectedly inserted a cross-tenant audit record';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END $$;

SELECT set_config('app.current_organization_id', 'phase1-org-a', true);
SELECT set_config('app.current_school_id', 'phase1-school-a', true);
SELECT set_config('app.current_user_id', 'phase1-user-a', true);
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "AuditLog" WHERE id = 'phase1-audit-org-a') THEN
    RAISE EXCEPTION 'Tenant context cannot read same-school audit row';
  END IF;
  IF EXISTS (SELECT 1 FROM "AuditLog" WHERE id = 'phase1-audit-org-b') THEN
    RAISE EXCEPTION 'Tenant context can read another organization audit row';
  END IF;
END $$;

UPDATE "AuditLog" SET action = 'tampered' WHERE id = 'phase1-audit-org-a';
DO $$
BEGIN
  IF (SELECT action FROM "AuditLog" WHERE id = 'phase1-audit-org-a') <> 'phase1.test' THEN
    RAISE EXCEPTION 'AuditLog update unexpectedly succeeded';
  END IF;
END $$;
DELETE FROM "AuditLog" WHERE id = 'phase1-audit-org-a';
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "AuditLog" WHERE id = 'phase1-audit-org-a') THEN
    RAISE EXCEPTION 'AuditLog delete unexpectedly succeeded';
  END IF;
END $$;

ROLLBACK;
