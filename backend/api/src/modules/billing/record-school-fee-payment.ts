import type { Prisma } from "@prisma/client";
import { postFeePayment } from "./school-accounting-ledger.js";

export type FeePaymentWriteScope = { organizationId: string; schoolId: string; userId: string };
export type FeePaymentWriteResult =
  | { kind: "NOT_FOUND" }
  | { kind: "NOT_PAYABLE" }
  | { kind: "OVERPAYMENT" }
  | { kind: "ALLOCATION_ERROR" }
  | { kind: "DUPLICATE" }
  | { kind: "IDEMPOTENT"; paymentId: string }
  | { kind: "RECORDED"; paymentId: string; invoiceId: string | null; installmentAllocations: Array<{ installmentId: string; amountMinor: number }> };

/** Single transaction path shared by manual reconciliation and verified gateway callbacks. */
export async function recordSchoolFeePayment(
  tx: Prisma.TransactionClient,
  scope: FeePaymentWriteScope,
  input: { chargeId: string; amountMinor: number; method: string; reference: string; paidAt: Date },
): Promise<FeePaymentWriteResult> {
  await tx.$queryRawUnsafe("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))::text", `${scope.organizationId}:${scope.schoolId}:fee:${input.chargeId}`);
  const charge = await tx.studentFeeCharge.findFirst({
    where: { id: input.chargeId, organizationId: scope.organizationId, schoolId: scope.schoolId, status: { in: ["PUBLISHED", "PARTIALLY_PAID", "OVERDUE"] } },
    include: { invoice: { include: { lines: true } }, installmentSchedule: { include: { installments: { orderBy: { sequence: "asc" } } } } },
  });
  if (!charge) return { kind: "NOT_FOUND" };
  const duplicate = await tx.studentFeePayment.findFirst({ where: { organizationId: scope.organizationId, schoolId: scope.schoolId, chargeId: charge.id, reference: input.reference } });
  if (duplicate) {
    const same = Math.round(Number(duplicate.amount) * 100) === input.amountMinor && duplicate.method === input.method && duplicate.paidAt.toISOString().slice(0, 10) === input.paidAt.toISOString().slice(0, 10);
    return same ? { kind: "IDEMPOTENT", paymentId: duplicate.id } : { kind: "DUPLICATE" };
  }
  const paidMinor = Math.round(Number(charge.amountPaid) * 100);
  const grossMinor = Math.round(Number(charge.amount) * 100);
  const invoice = charge.invoice;
  if (invoice && !["ISSUED", "PARTIALLY_PAID"].includes(invoice.status)) return { kind: "NOT_PAYABLE" };
  const payableMinor = invoice ? Math.round(Number(invoice.total) * 100) : grossMinor;
  const outstandingMinor = Math.max(0, payableMinor - paidMinor);
  if (input.amountMinor <= 0 || input.amountMinor > outstandingMinor || paidMinor + input.amountMinor > grossMinor) return { kind: "OVERPAYMENT" };

  const schedule = charge.installmentSchedule;
  const targets = (schedule?.installments || []).map(installment => {
    const lines = invoice?.lines.filter(line => line.sourceInstallmentId === installment.id) || [];
    const capacityMinor = lines.length ? lines.reduce((sum, line) => sum + Math.round(Number(line.netAmount) * 100), 0) : Math.round(Number(installment.amount) * 100);
    return { installment, capacityMinor, paidMinor: Math.min(capacityMinor, Math.round(Number(installment.amountPaid) * 100)) };
  });
  let historicalPaidRemainder = Math.max(0, paidMinor - targets.reduce((sum, item) => sum + item.paidMinor, 0));
  for (const target of targets) {
    if (historicalPaidRemainder <= 0) break;
    const amount = Math.min(target.capacityMinor - target.paidMinor, historicalPaidRemainder);
    target.paidMinor += amount;
    historicalPaidRemainder -= amount;
  }
  let remainingMinor = input.amountMinor;
  const allocations: Array<{ installmentId: string; amountMinor: number }> = [];
  for (const target of targets) {
    if (!remainingMinor) break;
    const amountMinor = Math.min(Math.max(0, target.capacityMinor - target.paidMinor), remainingMinor);
    if (amountMinor > 0) {
      allocations.push({ installmentId: target.installment.id, amountMinor });
      target.paidMinor += amountMinor;
      remainingMinor -= amountMinor;
    }
  }
  if (schedule && remainingMinor > 0) return { kind: "ALLOCATION_ERROR" };

  const payment = await tx.studentFeePayment.create({ data: {
    organizationId: scope.organizationId, schoolId: scope.schoolId, studentId: charge.studentId, chargeId: charge.id,
    ...(invoice ? { invoiceId: invoice.id } : {}), amount: (input.amountMinor / 100).toFixed(2), currency: charge.currency,
    method: input.method, reference: input.reference, paidAt: input.paidAt, recordedBy: scope.userId,
  } });
  await postFeePayment(tx, { organizationId: scope.organizationId, schoolId: scope.schoolId, actorUserId: scope.userId, paymentId: payment.id, amount: input.amountMinor / 100, currency: charge.currency, postingDate: input.paidAt });
  for (const target of targets) {
    await tx.feeInstallment.update({ where: { id: target.installment.id }, data: { amountPaid: (target.paidMinor / 100).toFixed(2), status: target.paidMinor >= target.capacityMinor ? "PAID" : target.paidMinor > 0 ? "PARTIALLY_PAID" : "DUE" } });
  }
  for (const allocation of allocations) await tx.feeInstallmentPaymentAllocation.create({ data: { organizationId: scope.organizationId, schoolId: scope.schoolId, paymentId: payment.id, installmentId: allocation.installmentId, amount: (allocation.amountMinor / 100).toFixed(2) } });
  if (schedule && targets.length) await tx.feeInstallmentSchedule.update({ where: { id: schedule.id }, data: { status: targets.every(item => item.paidMinor >= item.capacityMinor) ? "PAID" : "PARTIALLY_PAID" } });
  const nextPaidMinor = paidMinor + input.amountMinor;
  const invoiceDueMinor = Math.max(0, payableMinor - nextPaidMinor);
  if (invoice) await tx.schoolFeeInvoice.update({ where: { id: invoice.id }, data: { amountDue: (invoiceDueMinor / 100).toFixed(2), status: invoiceDueMinor === 0 ? "PAID" : "PARTIALLY_PAID" } });
  await tx.studentFeeCharge.update({ where: { id: charge.id }, data: { amountPaid: (nextPaidMinor / 100).toFixed(2), status: invoice ? invoiceDueMinor === 0 ? "PAID" : "PARTIALLY_PAID" : nextPaidMinor === grossMinor ? "PAID" : "PARTIALLY_PAID" } });
  await tx.auditLog.create({ data: { actorUserId: scope.userId, organizationId: scope.organizationId, schoolId: scope.schoolId, action: "student.fee.payment.recorded", resourceType: "StudentFeeCharge", resourceId: charge.id, outcome: "SUCCESS", metadata: { paymentId: payment.id, invoiceId: invoice?.id || null, amountMinor: input.amountMinor, reference: input.reference, installmentAllocationCount: allocations.length, paymentMethod: input.method } } });
  return { kind: "RECORDED", paymentId: payment.id, invoiceId: invoice?.id || null, installmentAllocations: allocations };
}
