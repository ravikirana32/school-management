-- Run as phase1_api after the P586-P588 migrations and test fixtures.
-- This single psql session proves transaction-local selector cleanup on reuse.
BEGIN;
SELECT set_config('app.current_organization_id', 'phase1-org-a', true);
SELECT set_config('app.current_school_id', 'phase1-school-a', true);
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "TeacherTaskReminderPolicy" WHERE id = 'phase1-policy-a') THEN
    RAISE EXCEPTION 'Tenant selector setup failed before connection reuse check';
  END IF;
END $$;
COMMIT;

BEGIN;
DO $$
DECLARE
  leaked_rows BIGINT;
  unexpected_policy RECORD;
BEGIN
  IF NULLIF(current_setting('app.current_organization_id', true), '') IS NOT NULL
     OR NULLIF(current_setting('app.current_school_id', true), '') IS NOT NULL THEN
    RAISE EXCEPTION 'Transaction-local tenant selectors leaked into a reused connection';
  END IF;
  SELECT count(*) INTO leaked_rows FROM "TeacherTaskReminderPolicy";
  IF leaked_rows <> 0 THEN
    RAISE EXCEPTION 'A reused connection exposed % tenant policy rows without scope', leaked_rows;
  END IF;

  FOR unexpected_policy IN
    SELECT tablename, policyname
      FROM pg_policies
     WHERE schemaname = current_schema()
       AND (coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~* 'app\.(notification_worker|document_scan_worker|parent_delivery_worker|report_card_verification)'
       AND NOT (
         (tablename IN ('NotificationOutbox', 'NotificationPreference', 'Guardian', 'StudentGuardian', 'ParentInvitation', 'NotificationDeliveryEvent', 'NotificationEmailSuppression', 'NotificationEmailSuppressionHashAlias')
           AND (coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~* 'app\.notification_worker')
         OR (tablename = 'ParentInvitation'
           AND (coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~* 'app\.parent_delivery_worker')
         OR (tablename IN ('StudentDocument', 'StaffDocument', 'HomeworkSubmissionAttachment', 'SchoolBrandAsset', 'AdmissionApplicationDocument', 'StudentFeeRefundReconciliationEvidence')
           AND (coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~* 'app\.document_scan_worker')
         OR (tablename IN ('ReportCardPdfArtifact', 'StudentReportCard', 'School', 'AcademicYear')
           AND (coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~* 'app\.report_card_verification')
       )
  LOOP
    RAISE EXCEPTION 'Unexpected worker GUC policy on %.%', unexpected_policy.tablename, unexpected_policy.policyname;
  END LOOP;
END $$;

SELECT set_config('app.notification_worker', 'true', true);
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "TeacherTaskReminderPolicy" WHERE id IN ('phase1-policy-a', 'phase1-policy-b', 'phase1-policy-c')) THEN
    RAISE EXCEPTION 'Notification worker context bypassed tenant scope';
  END IF;
END $$;
ROLLBACK;
