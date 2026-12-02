export type ResultMark = { studentId: string; score?: number; status?: "PRESENT" | "ABSENT" | "EXEMPT"; remarks?: string };
export type ResultExam = { id: string; subjectName: string; examName: string; maxMarks: number; marks: ResultMark[] };
export type ExamComponentMapping = { examId: string; subjectCode: string; componentKey: string };
export type GradeBand = { minimumPercent: number; grade: string; gradePoint?: number };
export type AbsencePolicy = "ZERO" | "EXCLUDE";
export type RankPolicy = "NONE" | "COMPETITION" | "DENSE";
export type ReportSubjectSpec = { code: string; name: string; components: { key: string; maxMarks: number }[] };
export type TermAggregationPolicy = { gradeBands: GradeBand[]; passPercent: number; absencePolicy: AbsencePolicy; rankPolicy: RankPolicy };

export function validateGradeBands(bands: GradeBand[]): boolean {
  return bands.length > 0 && bands.every((band, index) => Number.isFinite(band.minimumPercent) && band.minimumPercent >= 0 && band.minimumPercent <= 100 && band.grade.trim().length > 0 && (band.gradePoint === undefined || (Number.isFinite(band.gradePoint) && band.gradePoint >= 0 && band.gradePoint <= 10)) && (index === 0 || bands[index - 1]!.minimumPercent > band.minimumPercent));
}

export function aggregateTermResults(input: {
  studentIds: string[];
  subjects: ReportSubjectSpec[];
  exams: ResultExam[];
  mappings: ExamComponentMapping[];
  policy: TermAggregationPolicy;
}): { studentId: string; subjects: { code: string; components: Record<string, number>; componentStatuses: Record<string, "ASSESSED" | "ABSENT" | "EXEMPT" | "ASSESSED_WITH_ABSENCE" | "ASSESSED_WITH_EXEMPTION"> }[]; totalScore: number; totalMaxMarks: number; percentage: number; grade: string; gradePoint: number | null; pass: boolean; rank: number | null }[] {
  if (!validateGradeBands(input.policy.gradeBands)) throw new Error("Grade bands must be strictly descending by minimum percentage");
  if (!Number.isFinite(input.policy.passPercent) || input.policy.passPercent < 0 || input.policy.passPercent > 100) throw new Error("Pass percentage must be from 0 to 100");
  const examById = new Map(input.exams.map(exam => [exam.id, exam]));
  const subjectByCode = new Map(input.subjects.map(subject => [subject.code, subject]));
  if (input.mappings.length !== input.exams.length || new Set(input.mappings.map(mapping => mapping.examId)).size !== input.mappings.length) throw new Error("Every selected exam must map to exactly one report-card component");
  const mappingById = new Map<string, ExamComponentMapping>();
  const mappedMaximum = new Map<string, number>();
  for (const mapping of input.mappings) {
    const exam = examById.get(mapping.examId), subject = subjectByCode.get(mapping.subjectCode), component = subject?.components.find(candidate => candidate.key === mapping.componentKey);
    if (!exam || !subject || !component || subject.name.trim().toLowerCase() !== exam.subjectName.trim().toLowerCase()) throw new Error("Exam subject and report-card component mapping must match the schema");
    mappingById.set(exam.id, mapping);
    const key = `${subject.code}:${component.key}`;
    mappedMaximum.set(key, (mappedMaximum.get(key) || 0) + exam.maxMarks);
  }
  for (const subject of input.subjects) for (const component of subject.components) {
    if (Math.abs((mappedMaximum.get(`${subject.code}:${component.key}`) || 0) - component.maxMarks) > 0.001) throw new Error(`Mapped exam maximums must equal ${subject.name} / ${component.key} maximum marks`);
  }
  const rows = input.studentIds.map(studentId => {
    let totalScore = 0, totalMaxMarks = 0;
    const subjects = input.subjects.map(subject => {
      const components: Record<string, number> = {}, componentStatuses: Record<string, "ASSESSED" | "ABSENT" | "EXEMPT" | "ASSESSED_WITH_ABSENCE" | "ASSESSED_WITH_EXEMPTION"> = {};
      for (const component of subject.components) {
        const examMappings = input.mappings.filter(mapping => mapping.subjectCode === subject.code && mapping.componentKey === component.key);
        let score = 0, available = 0, present = 0, absent = 0, exempt = 0;
        for (const mapping of examMappings) {
          const exam = examById.get(mapping.examId)!;
          const mark = exam.marks.find(candidate => candidate.studentId === studentId);
          if (!mark) throw new Error(`Marks are incomplete for student ${studentId}; record PRESENT, ABSENT or EXEMPT for every selected exam`);
          const status = mark.status || "PRESENT";
          if (status === "EXEMPT") { exempt++; continue; }
          available += exam.maxMarks;
          if (status === "ABSENT") { absent++; if (input.policy.absencePolicy === "ZERO") continue; else { available -= exam.maxMarks; continue; } }
          if (typeof mark.score !== "number" || mark.score < 0 || mark.score > exam.maxMarks) throw new Error(`Invalid score recorded for student ${studentId}`);
          present++; score += mark.score;
        }
        const status = available === 0 && exempt === examMappings.length ? "EXEMPT" : absent > 0 && present === 0 ? "ABSENT" : absent > 0 ? "ASSESSED_WITH_ABSENCE" : exempt > 0 && present > 0 ? "ASSESSED_WITH_EXEMPTION" : "ASSESSED";
        components[component.key] = score;
        componentStatuses[component.key] = status;
        if (status !== "EXEMPT") { totalScore += score; totalMaxMarks += available; }
      }
      return { code: subject.code, components, componentStatuses };
    });
    const percentage = totalMaxMarks ? Math.round(totalScore / totalMaxMarks * 10000) / 100 : 0;
    const grade = input.policy.gradeBands.find(band => percentage >= band.minimumPercent) || input.policy.gradeBands[input.policy.gradeBands.length - 1]!;
    return { studentId, subjects, totalScore, totalMaxMarks, percentage, grade: grade.grade, gradePoint: grade.gradePoint ?? null, pass: percentage >= input.policy.passPercent, rank: null as number | null };
  });
  if (input.policy.rankPolicy !== "NONE") {
    const ordered = [...rows].sort((a, b) => b.percentage - a.percentage || a.studentId.localeCompare(b.studentId));
    let denseRank = 0, previous: number | undefined;
    ordered.forEach((row, index) => {
      if (previous === undefined || row.percentage !== previous) denseRank = input.policy.rankPolicy === "DENSE" ? denseRank + 1 : index + 1;
      rows.find(candidate => candidate.studentId === row.studentId)!.rank = denseRank;
      previous = row.percentage;
    });
  }
  return rows;
}
