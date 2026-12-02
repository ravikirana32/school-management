import { describe, expect, it } from "vitest";
import { calculatePayrollSegment, enumerateUtcDays, parseIsoDateOnly, payrollMinorUnits } from "./payroll-calculation.js";

describe("payroll calculation", () => {
  it("uses integer paise, prorates monthly components, and deducts unpaid leave once", () => {
    const result = calculatePayrollSegment({
      monthlyBaseMinor: 3000000,
      periodWorkingDays: 20,
      employedWorkingDays: 20,
      unpaidLeaveDays: 2,
      components: [
        { name: "HRA", kind: "earning", calculation: "percent", value: 20 },
        { name: "PF", kind: "deduction", calculation: "percent", value: 12 },
      ],
    });
    expect(result).toMatchObject({ baseMinor: 3000000, earningsMinor: 600000, deductionsMinor: 660000, grossMinor: 3600000, netMinor: 2940000, paidDays: 18 });
    expect(result.snapshot.at(-1)).toMatchObject({ name: "Unpaid leave", amountMinor: 300000 });
  });

  it("rejects deductions that exceed gross pay", () => {
    expect(() => calculatePayrollSegment({ monthlyBaseMinor: 10000, periodWorkingDays: 20, employedWorkingDays: 20, unpaidLeaveDays: 0, components: [{ name: "deduction", kind: "deduction", calculation: "fixed", value: 200 }] })).toThrow("PAYROLL_DEDUCTIONS_EXCEED_GROSS");
  });

  it("rounds configured money to paise and rejects excess precision", () => {
    expect(payrollMinorUnits(1234.56)).toBe(123456);
    expect(() => payrollMinorUnits(0.001)).toThrow("PAYROLL_INVALID_PRECISION");
  });

  it("parses real ISO dates only and enumerates inclusive UTC dates", () => {
    expect(parseIsoDateOnly("2027-02-28")?.toISOString()).toBe("2027-02-28T00:00:00.000Z");
    expect(parseIsoDateOnly("2027-02-30")).toBeNull();
    expect(enumerateUtcDays(new Date("2027-03-01T00:00:00Z"), new Date("2027-03-03T00:00:00Z"))).toHaveLength(3);
  });
});
