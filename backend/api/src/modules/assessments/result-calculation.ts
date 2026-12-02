export type AssessmentMark = { studentId: string; score: number; remarks?: string };
export type AssessmentGradeBand = { minimumPercent: number; grade: string; gradePoint?: number };
const defaultBands: AssessmentGradeBand[] = [{minimumPercent:90,grade:"A+"},{minimumPercent:80,grade:"A"},{minimumPercent:70,grade:"B"},{minimumPercent:60,grade:"C"},{minimumPercent:50,grade:"D"},{minimumPercent:40,grade:"E"},{minimumPercent:0,grade:"F"}];

export function calculateExamResult(mark: AssessmentMark, maxMarks: number, passMarks = 0, gradeBands: AssessmentGradeBand[] = defaultBands) {
  const safeMax = Number(maxMarks);
  const safeScore = Number(mark.score);
  if (!Number.isFinite(safeMax) || safeMax <= 0) throw new Error("Maximum marks must be positive");
  if (!Number.isFinite(safeScore) || safeScore < 0 || safeScore > safeMax) throw new Error("Score is outside the valid range");
  const percentage = Math.round((safeScore / safeMax) * 10000) / 100;
  const gradeBand = [...gradeBands].sort((a,b)=>b.minimumPercent-a.minimumPercent).find(band=>percentage>=band.minimumPercent) || gradeBands[gradeBands.length-1] || defaultBands[defaultBands.length-1]!;
  return { studentId: mark.studentId, score: safeScore, maxMarks: safeMax, percentage, grade:gradeBand.grade, gradePoint:gradeBand.gradePoint??null, pass: safeScore >= Number(passMarks), remarks: mark.remarks || null };
}


export function summarizeExamResults(marks: AssessmentMark[], maxMarks: number, passMarks = 0, gradeBands: AssessmentGradeBand[] = defaultBands) {
  const results = marks.map(mark => calculateExamResult(mark, maxMarks, passMarks, gradeBands));
  const passed = results.filter(result => result.pass).length;
  const failed = results.length - passed;
  const totalScore = results.reduce((sum, result) => sum + result.score, 0);
  return { results, summary: { studentCount: results.length, passed, failed, passPercentage: results.length ? Math.round((passed / results.length) * 10000) / 100 : 0, averagePercentage: results.length ? Math.round((results.reduce((sum, result) => sum + result.percentage, 0) / results.length) * 100) / 100 : 0, totalScore, maxPossibleScore: results.length * Number(maxMarks) } };
}
