-- P597: retain external settlement evidence and transparent leave/proration inputs.
ALTER TABLE "PayrollRun"
  ADD COLUMN "paymentReference" VARCHAR(120),
  ADD COLUMN "settlementNote" VARCHAR(1000);
ALTER TABLE "PayrollRunItem"
  ADD COLUMN "periodWorkingDays" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "paidDays" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "unpaidLeaveDays" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "PayrollRunItem"
  ADD CONSTRAINT "PayrollRunItem_day_counts_ck"
  CHECK ("periodWorkingDays" >= 0 AND "paidDays" >= 0 AND "unpaidLeaveDays" >= 0 AND "paidDays" + "unpaidLeaveDays" <= "periodWorkingDays");

-- Make Phase 7 records tenant and school isolated even with a restricted application role.
DO $$
DECLARE table_name TEXT;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'PayrollSalaryStructure','PayrollStaffAssignment','PayrollRun','PayrollRunItem',
    'HRVacancy','HRCandidate','HRInterview','HRLeaveRequest','HRPerformanceReview','HRLifecycleChecklist'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', table_name);
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I', table_name || '_p597_tenant_policy', table_name);
    EXECUTE format(
      'CREATE POLICY %I ON %I USING (current_setting(''app.is_platform_admin'', true) = ''true'' OR ("organizationId" = current_setting(''app.current_organization_id'', true) AND "schoolId" = current_setting(''app.current_school_id'', true))) WITH CHECK (current_setting(''app.is_platform_admin'', true) = ''true'' OR ("organizationId" = current_setting(''app.current_organization_id'', true) AND "schoolId" = current_setting(''app.current_school_id'', true)))',
      table_name || '_p597_tenant_policy', table_name
    );
  END LOOP;
END $$;
