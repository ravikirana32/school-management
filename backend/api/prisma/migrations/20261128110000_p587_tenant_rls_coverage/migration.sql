-- Add database-enforced tenant isolation to tenant tables that were created
-- without RLS. Existing policies are left intact and reviewed independently.
DO $$
DECLARE
  target RECORD;
  tenant_predicate TEXT;
  policy_name TEXT;
BEGIN
  FOR target IN
    SELECT c.relname AS table_name,
           BOOL_OR(col.column_name = 'organizationId') AS has_organization,
           BOOL_OR(col.column_name = 'schoolId') AS has_school
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      JOIN information_schema.columns col
        ON col.table_schema = n.nspname AND col.table_name = c.relname
     WHERE n.nspname = current_schema()
       AND c.relkind IN ('r', 'p')
       AND col.column_name IN ('organizationId', 'schoolId')
       AND NOT c.relrowsecurity
       AND c.relname <> 'AuditLog'
     GROUP BY c.relname
     ORDER BY c.relname
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', target.table_name);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', target.table_name);

    IF target.table_name = 'Role' THEN
      -- Shared system roles are readable only within an authenticated identity
      -- context; organization-owned roles remain organization-scoped.
      EXECUTE 'CREATE POLICY "Role_tenant_read" ON "Role" FOR SELECT USING (
        current_setting(''app.is_platform_admin'', true) = ''true''
        OR ("organizationId" IS NOT NULL AND "organizationId" = current_setting(''app.current_organization_id'', true))
        OR ("organizationId" IS NULL AND NULLIF(current_setting(''app.current_user_id'', true), '''') IS NOT NULL)
      )';
      EXECUTE 'CREATE POLICY "Role_tenant_write" ON "Role" FOR ALL USING (
        current_setting(''app.is_platform_admin'', true) = ''true''
        OR ("organizationId" IS NOT NULL AND "organizationId" = current_setting(''app.current_organization_id'', true))
      ) WITH CHECK (
        current_setting(''app.is_platform_admin'', true) = ''true''
        OR ("organizationId" IS NOT NULL AND "organizationId" = current_setting(''app.current_organization_id'', true))
      )';
    ELSE
      IF target.table_name = 'OrganizationInvitation' THEN
        tenant_predicate := '("organizationId" = current_setting(''app.current_organization_id'', true) AND (NULLIF(current_setting(''app.current_school_id'', true), '''') IS NULL OR "schoolId" IS NULL OR "schoolId" = current_setting(''app.current_school_id'', true))) OR "tokenHash" = NULLIF(current_setting(''app.organization_invitation_token_hash'', true), '''')';
      ELSE
        tenant_predicate := '';
        IF target.has_organization THEN
          tenant_predicate := '"organizationId" = current_setting(''app.current_organization_id'', true)';
        END IF;
        IF target.has_school THEN
          IF tenant_predicate <> '' THEN tenant_predicate := tenant_predicate || ' AND '; END IF;
          tenant_predicate := tenant_predicate || '"schoolId" = current_setting(''app.current_school_id'', true)';
        END IF;
      END IF;
      policy_name := 'phase1_tenant_isolation';
      EXECUTE format(
        'CREATE POLICY %I ON %I FOR ALL USING (current_setting(''app.is_platform_admin'', true) = ''true'' OR (%s)) WITH CHECK (current_setting(''app.is_platform_admin'', true) = ''true'' OR (%s))',
        policy_name, target.table_name, tenant_predicate, tenant_predicate
      );
    END IF;
  END LOOP;
END $$;
