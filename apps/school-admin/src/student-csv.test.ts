import { describe, expect, it } from "vitest";
import { parseStudentCsv, studentRowsToCsv } from "./student-csv";

describe("student CSV parsing and export", () => {
  it("parses valid and invalid rows with row-level errors", () => {
    const rows = parseStudentCsv(
      "admissionNumber,firstName,lastName,admissionDate\nA-01,Asha,Sharma,2026-06-01\n,Missing,Name,\nA_02,Valid,,bad-date",
    );

    expect(rows).toHaveLength(3);
    expect(rows[0].errors).toHaveLength(0);
    expect(rows[1].errors).toContain("Admission number is required");
    expect(rows[2].errors).toContain("Admission date must be YYYY-MM-DD");
  });

  it("escapes quotes in exported CSV cells", () => {
    const csv = studentRowsToCsv(
      [{ firstName: 'A "quoted" name', lastName: "Doe" }],
      ["firstName", "lastName"],
    );

    expect(csv).toBe('firstName,lastName\r\n"A ""quoted"" name","Doe"');
  });
});
