export type PayrollComponentInput = { name: string; kind: "earning" | "deduction"; calculation: "fixed" | "percent"; value: number };

export function payrollMinorUnits(value: number): number {
  if (!Number.isFinite(value) || value < 0) throw new Error("PAYROLL_INVALID_AMOUNT");
  const minor = Math.round(value * 100);
  if (!Number.isSafeInteger(minor) || Math.abs(value * 100 - minor) > 0.000001) throw new Error("PAYROLL_INVALID_PRECISION");
  return minor;
}

export function calculatePayrollSegment(input: {
  monthlyBaseMinor: number;
  periodWorkingDays: number;
  employedWorkingDays: number;
  unpaidLeaveDays: number;
  components: PayrollComponentInput[];
}) {
  const { monthlyBaseMinor, periodWorkingDays, employedWorkingDays, unpaidLeaveDays } = input;
  if (![monthlyBaseMinor, periodWorkingDays, employedWorkingDays, unpaidLeaveDays].every(Number.isSafeInteger)
    || monthlyBaseMinor < 0 || periodWorkingDays < 0 || employedWorkingDays < 0
    || unpaidLeaveDays < 0 || unpaidLeaveDays > employedWorkingDays || employedWorkingDays > periodWorkingDays) {
    throw new Error("PAYROLL_INVALID_PRORATION");
  }
  const paidDays = employedWorkingDays - unpaidLeaveDays;
  const baseMinor = periodWorkingDays ? Math.round(monthlyBaseMinor * employedWorkingDays / periodWorkingDays) : 0;
  let earningsMinor = 0;
  let deductionsMinor = 0;
  const snapshot: Array<Record<string, string | number>> = input.components.map(component => {
    const valueMinor = component.calculation === "fixed"
      ? (periodWorkingDays ? Math.round(payrollMinorUnits(component.value) * employedWorkingDays / periodWorkingDays) : 0)
      : Math.round(baseMinor * component.value / 100);
    if (!Number.isSafeInteger(valueMinor)) throw new Error("PAYROLL_INVALID_AMOUNT");
    if (component.kind === "earning") earningsMinor += valueMinor;
    else deductionsMinor += valueMinor;
    return { ...component, amountMinor: valueMinor };
  });
  if (unpaidLeaveDays > 0 && periodWorkingDays > 0) {
    const unpaidDeductionMinor = Math.round(monthlyBaseMinor * unpaidLeaveDays / periodWorkingDays);
    deductionsMinor += unpaidDeductionMinor;
    snapshot.push({ name: "Unpaid leave", kind: "deduction" as const, calculation: "working-day-proration", value: unpaidLeaveDays, amountMinor: unpaidDeductionMinor });
  }
  const grossMinor = baseMinor + earningsMinor;
  if (deductionsMinor > grossMinor) throw new Error("PAYROLL_DEDUCTIONS_EXCEED_GROSS");
  return { baseMinor, earningsMinor, deductionsMinor, grossMinor, netMinor: grossMinor - deductionsMinor, paidDays, snapshot };
}

export function enumerateUtcDays(start: Date, end: Date): Date[] {
  const first = Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate());
  const last = Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate());
  if (last < first) return [];
  const days: Date[] = [];
  for (let day = first; day <= last; day += 86_400_000) days.push(new Date(day));
  return days;
}

export function parseIsoDateOnly(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? date : null;
}
