-- Run as the restricted phase1_api role after P587 and after loading the
-- disposable P586/P587 fixtures described in docs/phases/P586/P586-STATUS.md.
-- AuditLog is deliberately excluded pending its identity/auth event policy.
BEGIN;

DO $$
DECLARE
  role_is_super BOOLEAN;
  role_bypasses_rls BOOLEAN;
  table_owner TEXT;
  missing RECORD;
BEGIN
  SELECT rolsuper, rolbypassrls INTO role_is_super, role_bypasses_rls
    FROM pg_roles WHERE rolname = current_user;
  IF role_is_super OR role_bypasses_rls THEN
    RAISE EXCEPTION 'RLS acceptance requires a non-superuser, NOBYPASSRLS role';
  END IF;
  SELECT pg_get_userbyid(relowner) INTO table_owner
    FROM pg_class WHERE oid = 'public."TeacherTaskReminderPolicy"'::regclass;
  IF table_owner = current_user OR pg_has_role(current_user, table_owner, 'USAGE') THEN
    RAISE EXCEPTION 'RLS acceptance role must not own or inherit ownership of the protected table';
  END IF;

  FOR missing IN
    SELECT c.relname AS table_name
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      LEFT JOIN pg_policies p ON p.schemaname = n.nspname AND p.tablename = c.relname
     WHERE n.nspname = current_schema()
       AND c.relkind IN ('r', 'p')
       AND c.relname <> 'AuditLog'
       AND EXISTS (
         SELECT 1 FROM information_schema.columns col
          WHERE col.table_schema = n.nspname
            AND col.table_name = c.relname
            AND col.column_name IN ('organizationId', 'schoolId')
       )
     GROUP BY c.relname, c.relrowsecurity, c.relforcerowsecurity
    HAVING NOT c.relrowsecurity OR NOT c.relforcerowsecurity
        OR NOT COALESCE(BOOL_OR(COALESCE(p.qual, '') ~* 'app\.current_(organization|school)_id'), FALSE)
        OR NOT COALESCE(BOOL_OR(COALESCE(p.with_check, '') ~* 'app\.current_(organization|school)_id'), FALSE)
     ORDER BY c.relname
  LOOP
    RAISE EXCEPTION 'Tenant RLS coverage missing or incomplete for table %', missing.table_name;
  END LOOP;
END $$;

SELECT set_config('app.current_organization_id', '', true);
SELECT set_config('app.current_school_id', '', true);
SELECT set_config('app.current_user_id', '', true);
SELECT set_config('app.organization_invitation_token_hash', '', true);
SELECT set_config('app.is_platform_admin', 'false', true);
SELECT set_config('app.parent_delivery_worker', 'false', true);
SELECT set_config('app.document_scan_worker', 'false', true);
SELECT set_config('app.notification_worker', 'false', true);
SELECT set_config('app.report_card_verification', 'false', true);
DO $$
DECLARE tenant_table RECORD; visible_rows BIGINT;
BEGIN
  FOR tenant_table IN
    SELECT c.relname AS table_name
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = current_schema()
       AND c.relkind IN ('r', 'p')
       AND c.relname <> 'AuditLog'
       AND EXISTS (
         SELECT 1 FROM information_schema.columns col
          WHERE col.table_schema = n.nspname
            AND col.table_name = c.relname
            AND col.column_name IN ('organizationId', 'schoolId')
       )
     ORDER BY c.relname
  LOOP
    EXECUTE format('SELECT count(*) FROM %I', tenant_table.table_name) INTO visible_rows;
    IF visible_rows > 0 THEN
      RAISE EXCEPTION 'Fail-closed RLS violation: % rows visible without identity/tenant context in %', visible_rows, tenant_table.table_name;
    END IF;
  END LOOP;
END $$;

SELECT set_config('app.current_user_id', 'phase1-test-user', true);
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "Role" WHERE id = 'phase1-global-role') THEN
    RAISE EXCEPTION 'Authenticated identity context cannot read shared system roles';
  END IF;
END $$;

SELECT set_config('app.current_user_id', '', true);
SELECT set_config('app.organization_invitation_token_hash', 'phase1-invitation-hash', true);
DO $$
BEGIN
  IF (SELECT count(*) FROM "OrganizationInvitation") <> 1
     OR NOT EXISTS (SELECT 1 FROM "OrganizationInvitation" WHERE id = 'phase1-invitation') THEN
    RAISE EXCEPTION 'Invitation-token context did not scope access to the matching invitation';
  END IF;
END $$;
SELECT set_config('app.organization_invitation_token_hash', '', true);

SELECT set_config('app.current_organization_id', 'phase1-org-a', true);
SELECT set_config('app.current_school_id', 'phase1-school-a', true);
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "OrganizationInvitation" WHERE id = 'phase1-invitation') THEN
    RAISE EXCEPTION 'School-scoped context exposed another school invitation';
  END IF;
END $$;
SELECT set_config('app.current_school_id', '', true);
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "OrganizationInvitation" WHERE id = 'phase1-invitation') THEN
    RAISE EXCEPTION 'Organization-scoped context cannot list school invitations';
  END IF;
END $$;

ROLLBACK;
