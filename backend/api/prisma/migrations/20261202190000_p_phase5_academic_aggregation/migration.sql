ALTER TABLE "HomeworkAssignment"
  ADD COLUMN IF NOT EXISTS "curriculumSubjectId" TEXT;

CREATE INDEX IF NOT EXISTS "HomeworkAssignment_org_school_curriculum_subject_idx"
  ON "HomeworkAssignment"("organizationId", "schoolId", "curriculumSubjectId");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'HomeworkAssignment_curriculum_subject_scope_fkey') THEN
    ALTER TABLE "HomeworkAssignment"
      ADD CONSTRAINT "HomeworkAssignment_curriculum_subject_scope_fkey"
      FOREIGN KEY ("curriculumSubjectId", "organizationId", "schoolId")
      REFERENCES "CurriculumSubject"("id", "organizationId", "schoolId")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

ALTER TABLE "SchoolAssessmentExam"
  ADD COLUMN IF NOT EXISTS "curriculumSubjectId" TEXT;

CREATE INDEX IF NOT EXISTS "SchoolAssessmentExam_org_school_curriculum_subject_idx"
  ON "SchoolAssessmentExam"("organizationId", "schoolId", "curriculumSubjectId");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'SchoolAssessmentExam_curriculum_subject_scope_fkey') THEN
    ALTER TABLE "SchoolAssessmentExam"
      ADD CONSTRAINT "SchoolAssessmentExam_curriculum_subject_scope_fkey"
      FOREIGN KEY ("curriculumSubjectId", "organizationId", "schoolId")
      REFERENCES "CurriculumSubject"("id", "organizationId", "schoolId")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
