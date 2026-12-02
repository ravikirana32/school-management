export type ExamMarkScopeError = "OUTSIDE_ENROLLED_ROSTER" | "OUTSIDE_TEACHER_ASSIGNMENT";
export type TeacherExamAssignment = { curriculumSubjectId: string | null; isClassTeacher: boolean };

/** Class teachers may cover the whole class; subject teachers only see their linked subject. */
export function filterTeacherAssignmentsForExam<T extends TeacherExamAssignment>(
  assignments: T[],
  exam: { curriculumSubjectId?: string | null; subjectName?: string },
  subjectNames: ReadonlyMap<string, string>
): T[] {
  const examSubject = exam.subjectName?.trim().toLocaleLowerCase();
  return assignments.filter(assignment => {
    if (assignment.isClassTeacher) return true;
    if (!assignment.curriculumSubjectId) return false;
    if (exam.curriculumSubjectId) return assignment.curriculumSubjectId === exam.curriculumSubjectId;
    return subjectNames.get(assignment.curriculumSubjectId)?.trim().toLocaleLowerCase() === examSubject;
  });
}

/** Validates mark writes against the active exam cohort and, for staff, their assigned cohort. */
export function validateExamMarkScope(
  studentIds: string[],
  enrolledStudentIds: Iterable<string>,
  teacherStudentIds?: Iterable<string>,
): ExamMarkScopeError | null {
  const enrolled = new Set(enrolledStudentIds);
  if (studentIds.some((studentId) => !enrolled.has(studentId))) return "OUTSIDE_ENROLLED_ROSTER";
  if (teacherStudentIds !== undefined) {
    const assigned = new Set(teacherStudentIds);
    if (studentIds.some((studentId) => !assigned.has(studentId))) return "OUTSIDE_TEACHER_ASSIGNMENT";
  }
  return null;
}
