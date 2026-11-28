export type ReportCardSubjectResult = { code: string; components: Record<string, number> };
type SubjectComponent = { key: string; maxMarks: unknown };
type SubjectSpec = { code: string; components: SubjectComponent[] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readSubjectSpecs(value: unknown): SubjectSpec[] | null {
  if (!isRecord(value) || !Array.isArray(value.subjects)) return null;
  const subjects: SubjectSpec[] = [];
  for (const candidate of value.subjects) {
    if (!isRecord(candidate) || typeof candidate.code !== "string" || !Array.isArray(candidate.components)) return null;
    const components: SubjectComponent[] = [];
    for (const component of candidate.components) {
      if (!isRecord(component) || typeof component.key !== "string") return null;
      components.push({ key: component.key, maxMarks: component.maxMarks });
    }
    subjects.push({ code: candidate.code, components });
  }
  return subjects;
}

export function validateReportCardSubjects(schemaDefinition: unknown, subjects: ReportCardSubjectResult[]): "OK" | "SCHEMA" | "SUBJECT" | "SCORE" {
  const specs = readSubjectSpecs(schemaDefinition);
  if (!specs) return "SCHEMA";
  const allowed = new Map(specs.map(subject => [subject.code, subject]));
  for (const subject of subjects) {
    const spec = allowed.get(subject.code);
    if (!spec || !Array.isArray(spec.components)) return "SUBJECT";
    for (const component of spec.components) {
      const score = subject.components[component.key];
      if (typeof component.maxMarks !== "number" || !Number.isFinite(component.maxMarks) || component.maxMarks <= 0 || typeof score !== "number" || !Number.isFinite(score) || score < 0 || score > component.maxMarks) return "SCORE";
    }
    if (Object.keys(subject.components).some(key => !spec.components.some(component => component.key === key))) return "SCORE";
  }
  return "OK";
}
