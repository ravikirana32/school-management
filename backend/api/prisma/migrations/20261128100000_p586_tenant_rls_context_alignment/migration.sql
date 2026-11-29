-- Align these tenant RLS policies with the transaction-local selectors set by
-- auth/tenant-context.ts, while preserving explicit platform-context access.
-- The earlier policies referenced unset GUC names and hid tenant-scoped rows.
DROP POLICY IF EXISTS "CurriculumLessonReflectionTask_tenant_scope" ON "CurriculumLessonReflectionTask";
CREATE POLICY "CurriculumLessonReflectionTask_tenant_scope"
  ON "CurriculumLessonReflectionTask"
  USING (
    current_setting('app.is_platform_admin', true) = 'true'
    OR ("organizationId" = current_setting('app.current_organization_id', true)
    AND "schoolId" = current_setting('app.current_school_id', true))
  )
  WITH CHECK (
    current_setting('app.is_platform_admin', true) = 'true'
    OR ("organizationId" = current_setting('app.current_organization_id', true)
    AND "schoolId" = current_setting('app.current_school_id', true))
  );

DROP POLICY IF EXISTS "CurriculumLessonReflectionTaskNotification_tenant_policy" ON "CurriculumLessonReflectionTaskNotification";
CREATE POLICY "CurriculumLessonReflectionTaskNotification_tenant_policy"
  ON "CurriculumLessonReflectionTaskNotification"
  USING (
    current_setting('app.is_platform_admin', true) = 'true'
    OR ("organizationId" = current_setting('app.current_organization_id', true)
    AND "schoolId" = current_setting('app.current_school_id', true))
  )
  WITH CHECK (
    current_setting('app.is_platform_admin', true) = 'true'
    OR ("organizationId" = current_setting('app.current_organization_id', true)
    AND "schoolId" = current_setting('app.current_school_id', true))
  );

DROP POLICY IF EXISTS "TeacherTaskReminderPolicy_tenant_policy" ON "TeacherTaskReminderPolicy";
CREATE POLICY "TeacherTaskReminderPolicy_tenant_policy"
  ON "TeacherTaskReminderPolicy"
  USING (
    current_setting('app.is_platform_admin', true) = 'true'
    OR ("organizationId" = current_setting('app.current_organization_id', true)
    AND "schoolId" = current_setting('app.current_school_id', true))
  )
  WITH CHECK (
    current_setting('app.is_platform_admin', true) = 'true'
    OR ("organizationId" = current_setting('app.current_organization_id', true)
    AND "schoolId" = current_setting('app.current_school_id', true))
  );

DROP POLICY IF EXISTS "TeacherTaskReminderPolicyAudit_tenant_policy" ON "TeacherTaskReminderPolicyAudit";
CREATE POLICY "TeacherTaskReminderPolicyAudit_tenant_policy"
  ON "TeacherTaskReminderPolicyAudit"
  USING (
    current_setting('app.is_platform_admin', true) = 'true'
    OR ("organizationId" = current_setting('app.current_organization_id', true)
    AND "schoolId" = current_setting('app.current_school_id', true))
  )
  WITH CHECK (
    current_setting('app.is_platform_admin', true) = 'true'
    OR ("organizationId" = current_setting('app.current_organization_id', true)
    AND "schoolId" = current_setting('app.current_school_id', true))
  );
