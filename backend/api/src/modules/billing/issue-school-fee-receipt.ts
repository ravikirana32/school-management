import type { Prisma } from "@prisma/client";

export async function issueSchoolFeeReceipt(tx: Prisma.TransactionClient, args: { organizationId: string; schoolId: string; userId: string; paymentId: string }) {
  const existing = await tx.schoolFeeReceipt.findFirst({ where: { paymentId: args.paymentId, organizationId: args.organizationId, schoolId: args.schoolId } });
  if (existing) {
    await tx.studentFeePayment.updateMany({ where: { id: args.paymentId, organizationId: args.organizationId, schoolId: args.schoolId, receiptNumber: null }, data: { receiptNumber: existing.receiptNumber } });
    return existing;
  }
  const payment = await tx.studentFeePayment.findFirst({ where: { id: args.paymentId, organizationId: args.organizationId, schoolId: args.schoolId }, include: { charge: true, invoice: true, installmentAllocations: { include: { installment: true } } } });
  if (!payment || payment.status === "REVERSED") return null;
  const school = await tx.school.findFirst({ where: { id: args.schoolId, organizationId: args.organizationId }, select: { name: true, code: true, timezone: true } });
  const configuration = await tx.$queryRaw<Array<{ configuration: Prisma.JsonValue }>>`SELECT "configuration" FROM "SchoolFinanceConfiguration" WHERE "organizationId"=${args.organizationId} AND "schoolId"=${args.schoolId} LIMIT 1`;
  const raw = configuration[0]?.configuration;
  const config = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Prisma.JsonObject : {};
  const prefix = String(config.feeReceiptPrefix || "FEE").trim().toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 12) || "FEE";
  const counter = await tx.schoolFeeReceiptCounter.upsert({ where: { organizationId_schoolId: { organizationId: args.organizationId, schoolId: args.schoolId } }, create: { organizationId: args.organizationId, schoolId: args.schoolId, lastSequence: 1 }, update: { lastSequence: { increment: 1 } } });
  const receiptNumber = `${prefix}-${String(counter.lastSequence).padStart(6, "0")}`;
  const receipt = await tx.schoolFeeReceipt.create({ data: {
    organizationId: args.organizationId, schoolId: args.schoolId, studentId: payment.studentId, chargeId: payment.chargeId,
    invoiceId: payment.invoiceId, invoiceNumber: payment.invoice?.invoiceNumber || null, paymentId: payment.id,
    receiptNumber, amount: payment.amount, currency: payment.currency, paymentMethod: payment.method,
    paymentReference: payment.reference, paidAt: payment.paidAt,
    allocationSnapshot: payment.installmentAllocations.map(allocation => ({ installmentSequence: allocation.installment.sequence, dueAt: allocation.installment.dueAt, amount: allocation.amount })),
    schoolSnapshot: { schoolName: school?.name || "", schoolCode: school?.code || "", timezone: school?.timezone || "Asia/Kolkata", receiptPrefix: prefix },
    issuedBy: args.userId,
  } });
  await tx.auditLog.create({ data: { actorUserId: args.userId, organizationId: args.organizationId, schoolId: args.schoolId, action: "student.fee.receipt.issued", resourceType: "SchoolFeeReceipt", resourceId: receipt.id, outcome: "SUCCESS", metadata: { receiptNumber, paymentId: payment.id, amount: String(payment.amount) } } });
  await tx.studentFeePayment.update({ where: { id: payment.id }, data: { receiptNumber } });
  return receipt;
}
