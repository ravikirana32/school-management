import { describe, expect, it } from "vitest";
import { filterTeacherAssignmentsForExam, validateExamMarkScope } from "./exam-mark-scope.js";

describe("validateExamMarkScope", () => {
  it("accepts only active enrollments in the exam cohort", () => {
    expect(validateExamMarkScope(["a", "b"], ["a", "b"])).toBeNull();
    expect(validateExamMarkScope(["a", "former-student"], ["a", "b"])).toBe("OUTSIDE_ENROLLED_ROSTER");
    expect(validateExamMarkScope(["a"], [])).toBe("OUTSIDE_ENROLLED_ROSTER");
  });

  it("restricts staff to assigned students without narrowing school operators", () => {
    expect(validateExamMarkScope(["a"], ["a", "b"], ["a"])).toBeNull();
    expect(validateExamMarkScope(["b"], ["a", "b"], ["a"])).toBe("OUTSIDE_TEACHER_ASSIGNMENT");
    expect(validateExamMarkScope(["b"], ["a", "b"])).toBeNull();
  });
});

describe("filterTeacherAssignmentsForExam", () => {
  const assignments = [
    { curriculumSubjectId: "math-id", isClassTeacher: false },
    { curriculumSubjectId: "science-id", isClassTeacher: false },
    { curriculumSubjectId: null, isClassTeacher: true },
    { curriculumSubjectId: null, isClassTeacher: false }
  ];

  it("limits subject teachers to the matching curriculum subject and preserves class-teacher access", () => {
    const names = new Map([["math-id", "Mathematics"], ["science-id", "Science"]]);
    expect(filterTeacherAssignmentsForExam(assignments, { curriculumSubjectId: "math-id", subjectName: "Mathematics" }, names))
      .toEqual([assignments[0], assignments[2]]);
    expect(filterTeacherAssignmentsForExam(assignments, { subjectName: "Science" }, names))
      .toEqual([assignments[1], assignments[2]]);
  });
});
