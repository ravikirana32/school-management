-- Run as the restricted phase1_api role after applying migrations and loading
-- the disposable Phase 1 fixtures documented in P586 verification.
BEGIN;

DO $$
DECLARE
  role_is_super BOOLEAN;
  role_bypasses_rls BOOLEAN;
  table_owner TEXT;
BEGIN
  SELECT rolsuper, rolbypassrls INTO role_is_super, role_bypasses_rls
    FROM pg_roles WHERE rolname = current_user;
  IF role_is_super OR role_bypasses_rls THEN
    RAISE EXCEPTION 'RLS acceptance must run as a non-superuser, NOBYPASSRLS role';
  END IF;
  SELECT pg_get_userbyid(relowner) INTO table_owner
    FROM pg_class WHERE oid = 'public."TeacherTaskReminderPolicy"'::regclass;
  IF table_owner = current_user OR pg_has_role(current_user, table_owner, 'USAGE') THEN
    RAISE EXCEPTION 'RLS acceptance role must not own or inherit ownership of the protected table';
  END IF;
END $$;

SELECT set_config('app.current_organization_id', '', true);
SELECT set_config('app.current_school_id', '', true);
SELECT set_config('app.is_platform_admin', 'false', true);
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "TeacherTaskReminderPolicy") THEN
    RAISE EXCEPTION 'RLS failed closed-context check';
  END IF;
END $$;

SELECT set_config('app.is_platform_admin', 'true', true);
DO $$
BEGIN
  IF (SELECT count(*) FROM "TeacherTaskReminderPolicy") <> 3 THEN
    RAISE EXCEPTION 'Platform context cannot inspect the configured reminder policies';
  END IF;
END $$;
SELECT set_config('app.is_platform_admin', 'false', true);

SELECT set_config('app.current_organization_id', 'phase1-org-a', true);
SELECT set_config('app.current_school_id', 'phase1-school-a', true);
DO $$
DECLARE visible_count INTEGER;
BEGIN
  SELECT count(*) INTO visible_count FROM "TeacherTaskReminderPolicy";
  IF visible_count <> 1 OR NOT EXISTS (SELECT 1 FROM "TeacherTaskReminderPolicy" WHERE id = 'phase1-policy-a') THEN
    RAISE EXCEPTION 'RLS failed same-school allow check: visible rows=%', visible_count;
  END IF;
  IF EXISTS (SELECT 1 FROM "TeacherTaskReminderPolicy" WHERE id IN ('phase1-policy-b', 'phase1-policy-c')) THEN
    RAISE EXCEPTION 'RLS exposed another school or organization';
  END IF;
  UPDATE "TeacherTaskReminderPolicy" SET "dueSoonEnabled" = false WHERE id = 'phase1-policy-a';
  GET DIAGNOSTICS visible_count = ROW_COUNT;
  IF visible_count <> 1 THEN
    RAISE EXCEPTION 'RLS denied same-school update';
  END IF;
  UPDATE "TeacherTaskReminderPolicy" SET "dueSoonEnabled" = false WHERE id = 'phase1-policy-b';
  GET DIAGNOSTICS visible_count = ROW_COUNT;
  IF visible_count <> 0 THEN
    RAISE EXCEPTION 'RLS allowed cross-school update';
  END IF;
END $$;

-- A mismatched org/school insert must raise 42501.
DO $$
BEGIN
  BEGIN
    INSERT INTO "TeacherTaskReminderPolicy" (id, "organizationId", "schoolId", "updatedAt")
    VALUES ('phase1-policy-invalid-write', 'phase1-org-b', 'phase1-school-e', now());
    RAISE EXCEPTION 'RLS allowed cross-organization insert';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END $$;

DO $$
DECLARE aligned_count INTEGER;
BEGIN
  SELECT count(*) INTO aligned_count
    FROM pg_policies
   WHERE schemaname = current_schema()
     AND tablename IN (
       'CurriculumLessonReflectionTask',
       'CurriculumLessonReflectionTaskNotification',
       'TeacherTaskReminderPolicy',
       'TeacherTaskReminderPolicyAudit'
     )
     AND coalesce(qual, '') ~* 'app\.current_organization_id'
     AND coalesce(with_check, '') ~* 'app\.current_organization_id'
     AND coalesce(qual, '') ~* 'app\.current_school_id'
     AND coalesce(with_check, '') ~* 'app\.current_school_id';
  IF aligned_count <> 4 THEN
    RAISE EXCEPTION 'Expected 4 tenant-context-aligned policies; found %', aligned_count;
  END IF;
  SELECT count(*) INTO aligned_count
    FROM pg_policies
   WHERE schemaname = current_schema()
     AND tablename IN (
       'CurriculumLessonReflectionTask',
       'CurriculumLessonReflectionTaskNotification',
       'TeacherTaskReminderPolicy',
       'TeacherTaskReminderPolicyAudit'
     )
     AND coalesce(qual, '') ~* 'app\.is_platform_admin'
     AND coalesce(with_check, '') ~* 'app\.is_platform_admin';
  IF aligned_count <> 4 THEN
    RAISE EXCEPTION 'Expected platform access on four aligned policies; found %', aligned_count;
  END IF;
END $$;

ROLLBACK;
