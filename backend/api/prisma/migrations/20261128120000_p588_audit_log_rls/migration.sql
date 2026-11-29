-- Audit records are append-only. Users may create records for their own
-- identity events; tenant requests may create/read records in their scope;
-- platform operations may access the full audit stream.
ALTER TABLE "AuditLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AuditLog" FORCE ROW LEVEL SECURITY;

CREATE POLICY "AuditLog_scoped_read" ON "AuditLog"
  FOR SELECT
  USING (
    current_setting('app.is_platform_admin', true) = 'true'
    OR (
      "actorUserId" = NULLIF(current_setting('app.current_user_id', true), '')
      AND "organizationId" IS NULL
      AND "schoolId" IS NULL
    )
    OR (
      "organizationId" = NULLIF(current_setting('app.current_organization_id', true), '')
      AND (
        NULLIF(current_setting('app.current_school_id', true), '') IS NULL
        OR "schoolId" IS NULL
        OR "schoolId" = NULLIF(current_setting('app.current_school_id', true), '')
      )
    )
  );

CREATE POLICY "AuditLog_scoped_insert" ON "AuditLog"
  FOR INSERT
  WITH CHECK (
    current_setting('app.is_platform_admin', true) = 'true'
    OR (
      "actorUserId" = NULLIF(current_setting('app.current_user_id', true), '')
      AND "organizationId" IS NULL
      AND "schoolId" IS NULL
    )
    OR (
      "organizationId" = NULLIF(current_setting('app.current_organization_id', true), '')
      AND (
        NULLIF(current_setting('app.current_school_id', true), '') IS NULL
        OR "schoolId" IS NULL
        OR "schoolId" = NULLIF(current_setting('app.current_school_id', true), '')
      )
    )
  );

-- No UPDATE or DELETE policy: audit records are immutable to the API role.
