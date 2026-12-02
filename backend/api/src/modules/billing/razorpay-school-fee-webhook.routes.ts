import { createHash } from "node:crypto";
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { env } from "../../config/env.js";
import { prisma } from "../../lib/prisma.js";
import { withPlatformContext, withTenantContext } from "../auth/tenant-context.js";
import { issueSchoolFeeReceipt } from "./issue-school-fee-receipt.js";
import { recordSchoolFeePayment } from "./record-school-fee-payment.js";
import { RazorpayFeeGateway } from "./razorpay-fee-gateway.js";

export const razorpaySchoolFeeWebhookRouter = Router();
const payloadSchema = z.object({
  event: z.string().min(1).max(100),
  payload: z.object({
    payment_link: z.object({ entity: z.object({ id: z.string().min(1), status: z.string().optional(), amount: z.number().int().nonnegative().optional(), amount_paid: z.number().int().nonnegative().optional(), currency: z.string().length(3).optional(), payments: z.array(z.object({ id: z.string().min(1), amount: z.number().int().nonnegative(), currency: z.string().length(3), created_at: z.number().int().optional() })).nullable().optional() }).passthrough() }).optional(),
  }).passthrough().optional(),
}).passthrough();

razorpaySchoolFeeWebhookRouter.post("/", async (req: Request, res: Response) => {
  if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET || !env.RAZORPAY_WEBHOOK_SECRET) return res.status(503).json({ error: "Razorpay school-fee webhook is not configured" });
  const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
  const signature = req.get("x-razorpay-signature") || "";
  const eventId = (req.get("x-razorpay-event-id") || "").trim();
  const gateway = new RazorpayFeeGateway(env.RAZORPAY_KEY_ID, env.RAZORPAY_KEY_SECRET);
  if (!rawBody || rawBody.length > 64 * 1024 || !gateway.verifyWebhook(rawBody, signature, env.RAZORPAY_WEBHOOK_SECRET)) return res.status(401).json({ error: "Invalid Razorpay webhook signature" });
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(eventId)) return res.status(400).json({ error: "A valid Razorpay event ID is required" });
  let decoded: unknown;
  try { decoded = JSON.parse(rawBody.toString("utf8")); } catch { return res.status(400).json({ error: "Invalid webhook JSON" }); }
  const parsed = payloadSchema.safeParse(decoded);
  if (!parsed.success) return res.status(400).json({ error: "Invalid Razorpay payment-link event payload" });
  const eventType = parsed.data.event;
  const link = parsed.data.payload?.payment_link?.entity;
  if (!link?.id) return res.status(200).json({ received: true, ignored: true });
  const checkout = await withPlatformContext(prisma, tx => tx.schoolFeeGatewayCheckout.findFirst({ where: { provider: "RAZORPAY", providerPaymentLinkId: link.id } }));
  if (!checkout) return res.status(200).json({ received: true, ignored: true });
  const payloadHash = createHash("sha256").update(rawBody).digest("hex");
  const globalEvent = await withPlatformContext(prisma, tx => tx.schoolFeeGatewayWebhookEvent.findFirst({ where: { provider: "RAZORPAY", providerEventId: eventId } }));
  if (globalEvent && globalEvent.payloadHash !== payloadHash) return res.status(409).json({ error: "Razorpay event ID was reused with a different payload" });
  if (globalEvent && ["PROCESSED", "IGNORED"].includes(globalEvent.processingStatus)) return res.status(200).json({ received: true, duplicate: true });
  const tenant = { organizationId: checkout.organizationId, schoolId: checkout.schoolId, userId: checkout.createdBy };
  const registration = await withTenantContext(prisma, tenant, async tx => {
    const existing = await tx.schoolFeeGatewayWebhookEvent.findFirst({ where: { provider: "RAZORPAY", providerEventId: eventId } });
    if (existing) {
      if (existing.payloadHash !== payloadHash) return { kind: "CONFLICT" as const };
      if (["PROCESSED", "IGNORED"].includes(existing.processingStatus)) return { kind: "DUPLICATE" as const };
      return { kind: "RETRY" as const };
    }
    await tx.schoolFeeGatewayWebhookEvent.create({ data: { organizationId: checkout.organizationId, schoolId: checkout.schoolId, checkoutId: checkout.id, provider: "RAZORPAY", providerEventId: eventId, eventType, payloadHash, processingStatus: "RECEIVED" } });
    return { kind: "NEW" as const };
  });
  if (registration.kind === "CONFLICT") return res.status(409).json({ error: "Razorpay event ID was reused with a different payload" });
  if (registration.kind === "DUPLICATE") return res.status(200).json({ received: true, duplicate: true });
  try {
    const outcome = await withTenantContext(prisma, tenant, async tx => {
      await tx.$queryRawUnsafe("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))::text", `${checkout.organizationId}:${checkout.schoolId}:gateway-checkout:${checkout.id}`);
      const current = await tx.schoolFeeGatewayCheckout.findFirst({ where: { id: checkout.id, organizationId: checkout.organizationId, schoolId: checkout.schoolId } });
      if (!current) return "MISSING" as const;
      if (current.status === "PAID") return "ALREADY_PAID" as const;
      if (eventType === "payment_link.expired" || eventType === "payment_link.cancelled") {
        await tx.schoolFeeGatewayCheckout.update({ where: { id: current.id }, data: { status: eventType.endsWith("expired") ? "EXPIRED" : "CANCELLED" } });
        await tx.schoolFeeGatewayWebhookEvent.updateMany({ where: { provider: "RAZORPAY", providerEventId: eventId }, data: { processingStatus: "PROCESSED", processedAt: new Date() } });
        return "UPDATED" as const;
      }
      if (eventType !== "payment_link.paid") {
        await tx.schoolFeeGatewayWebhookEvent.updateMany({ where: { provider: "RAZORPAY", providerEventId: eventId }, data: { processingStatus: "IGNORED", processedAt: new Date() } });
        return "IGNORED" as const;
      }
      const payments = link.payments || [];
      if (link.status !== "paid" || !payments.length || link.amount_paid !== Math.round(Number(current.amount) * 100) || link.amount !== Math.round(Number(current.amount) * 100) || link.currency?.toUpperCase() !== current.currency.toUpperCase()) {
        await tx.schoolFeeGatewayCheckout.update({ where: { id: current.id }, data: { status: "REVIEW_REQUIRED" } });
        await tx.schoolFeeGatewayWebhookEvent.updateMany({ where: { provider: "RAZORPAY", providerEventId: eventId }, data: { processingStatus: "CONFLICT", lastErrorCode: "PAYMENT_LINK_AMOUNT_OR_STATUS_MISMATCH", processedAt: new Date() } });
        return "REVIEW_REQUIRED" as const;
      }
      const payment = payments[0]!;
      if (payment.amount !== link.amount || payment.currency.toUpperCase() !== current.currency.toUpperCase()) {
        await tx.schoolFeeGatewayCheckout.update({ where: { id: current.id }, data: { status: "REVIEW_REQUIRED" } });
        await tx.schoolFeeGatewayWebhookEvent.updateMany({ where: { provider: "RAZORPAY", providerEventId: eventId }, data: { processingStatus: "CONFLICT", lastErrorCode: "PAYMENT_AMOUNT_MISMATCH", processedAt: new Date() } });
        return "REVIEW_REQUIRED" as const;
      }
      const paidAt = payment.created_at ? new Date(payment.created_at * 1000) : new Date();
      const recorded = await recordSchoolFeePayment(tx, tenant, { chargeId: current.chargeId, amountMinor: payment.amount, method: "RAZORPAY", reference: `RAZORPAY:${payment.id}`, paidAt });
      if (recorded.kind === "OVERPAYMENT" || recorded.kind === "NOT_PAYABLE" || recorded.kind === "NOT_FOUND" || recorded.kind === "ALLOCATION_ERROR" || recorded.kind === "DUPLICATE") {
        await tx.schoolFeeGatewayCheckout.update({ where: { id: current.id }, data: { status: "REVIEW_REQUIRED" } });
        await tx.schoolFeeGatewayWebhookEvent.updateMany({ where: { provider: "RAZORPAY", providerEventId: eventId }, data: { processingStatus: "CONFLICT", lastErrorCode: `LEDGER_${recorded.kind}`, processedAt: new Date() } });
        return "REVIEW_REQUIRED" as const;
      }
      const paymentId = recorded.paymentId;
      await issueSchoolFeeReceipt(tx, { organizationId: current.organizationId, schoolId: current.schoolId, userId: current.createdBy, paymentId });
      await tx.schoolFeeGatewayCheckout.update({ where: { id: current.id }, data: { status: "PAID", providerPaymentId: payment.id, paidAt } });
      await tx.schoolFeeGatewayWebhookEvent.updateMany({ where: { provider: "RAZORPAY", providerEventId: eventId }, data: { processingStatus: "PROCESSED", processedAt: new Date() } });
      return "PAID" as const;
    });
    if (outcome === "REVIEW_REQUIRED") return res.status(200).json({ received: true, reviewRequired: true });
    return res.status(200).json({ received: true, outcome: outcome.toLowerCase() });
  } catch {
    await withTenantContext(prisma, tenant, tx => tx.schoolFeeGatewayWebhookEvent.updateMany({ where: { provider: "RAZORPAY", providerEventId: eventId, processingStatus: { in: ["RECEIVED", "RETRYABLE_FAILURE"] } }, data: { processingStatus: "RETRYABLE_FAILURE", lastErrorCode: "PROCESSING_FAILED" } }));
    return res.status(500).json({ error: "Razorpay fee event could not be reconciled; delivery can be retried" });
  }
});
