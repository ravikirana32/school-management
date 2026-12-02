import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { RazorpayFeeGateway } from "./razorpay-fee-gateway.js";

describe("Razorpay fee payment links", () => {
  const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

  it("creates a full amount hosted link using paise, a stable reference and school/student notes", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response({ id: "plink_test123", short_url: "https://rzp.io/i/test123", amount: 125050, amount_paid: 0, currency: "INR", reference_id: "fee_ref_123", status: "created" }));
    const gateway = new RazorpayFeeGateway("rzp_test_key", "test_secret_12345678", undefined, fetcher);
    const link = await gateway.createPaymentLink({ amountMinor: 125050, currency: "INR", referenceId: "fee_ref_123", description: "Term fee", notes: { checkoutId: "co_1", schoolId: "school_1" }, expireBy: 1_900_000_000 });
    expect(link.id).toBe("plink_test123");
    const [, init] = fetcher.mock.calls[0]!;
    expect((init?.headers as Record<string, string>).authorization).toBe(`Basic ${Buffer.from("rzp_test_key:test_secret_12345678").toString("base64")}`);
    expect(JSON.parse(String(init?.body))).toMatchObject({ amount: 125050, currency: "INR", reference_id: "fee_ref_123", accept_partial: false, reminder_enable: false, notes: { checkoutId: "co_1", schoolId: "school_1" } });
  });

  it("rejects mismatched, unsafe and provider-failed responses", async () => {
    const mismatched = new RazorpayFeeGateway("key", "1234567890123456", undefined, vi.fn<typeof fetch>().mockResolvedValue(response({ id: "plink_x", short_url: "https://rzp.io/i/x", amount: 10, currency: "INR", reference_id: "other" })));
    await expect(mismatched.createPaymentLink({ amountMinor: 100, currency: "INR", referenceId: "wanted", description: "fee", notes: {}, expireBy: 1 })).rejects.toThrow("does not match");
    const unsafe = new RazorpayFeeGateway("key", "1234567890123456", undefined, vi.fn<typeof fetch>().mockResolvedValue(response({ id: "plink_x", short_url: "https://evil.example/x", amount: 100, currency: "INR", reference_id: "wanted" })));
    await expect(unsafe.createPaymentLink({ amountMinor: 100, currency: "INR", referenceId: "wanted", description: "fee", notes: {}, expireBy: 1 })).rejects.toThrow("untrusted");
    const failed = new RazorpayFeeGateway("key", "1234567890123456", undefined, vi.fn<typeof fetch>().mockResolvedValue(response({ error: { description: "bad key" } }, 401)));
    await expect(failed.createPaymentLink({ amountMinor: 100, currency: "INR", referenceId: "wanted", description: "fee", notes: {}, expireBy: 1 })).rejects.toThrow("bad key");
  });

  it("verifies webhook signatures over the exact raw request bytes", () => {
    const secret = "razorpay-webhook-secret";
    const raw = Buffer.from('{"event":"payment_link.paid"}');
    const signature = createHmac("sha256", secret).update(raw).digest("hex");
    const gateway = new RazorpayFeeGateway("key", "1234567890123456");
    expect(gateway.verifyWebhook(raw, signature, secret)).toBe(true);
    expect(gateway.verifyWebhook(Buffer.from('{ "event":"payment_link.paid"}'), signature, secret)).toBe(false);
    expect(gateway.verifyWebhook(raw, "xyz", secret)).toBe(false);
  });
});
