-- Student account school discovery needs to find active links before a tenant
-- is selected. Keep all tenant reads/writes scoped while allowing the existing
-- platform-context discovery helper to inspect its link index.
DROP POLICY IF EXISTS "StudentAccountLink_tenant_policy" ON "StudentAccountLink";
CREATE POLICY "StudentAccountLink_tenant_policy"
  ON "StudentAccountLink"
  USING (
    current_setting('app.is_platform_admin', true) = 'true'
    OR (
      "organizationId" = current_setting('app.current_organization_id', true)
      AND "schoolId" = current_setting('app.current_school_id', true)
    )
  )
  WITH CHECK (
    current_setting('app.is_platform_admin', true) = 'true'
    OR (
      "organizationId" = current_setting('app.current_organization_id', true)
      AND "schoolId" = current_setting('app.current_school_id', true)
    )
  );
