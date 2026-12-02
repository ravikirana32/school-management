import { createHmac, timingSafeEqual } from "node:crypto";

export type RazorpayPaymentLink = {
  id: string;
  short_url: string;
  amount: number;
  amount_paid: number;
  currency: string;
  reference_id: string;
  status: string;
  payments?: Array<{ id: string; amount: number; currency: string; status?: string }> | null;
};

export class RazorpayFeeGateway {
  constructor(
    private readonly keyId: string,
    private readonly keySecret: string,
    private readonly apiBaseUrl = "https://api.razorpay.com/v1",
    private readonly request: typeof fetch = fetch,
  ) {}

  async createPaymentLink(input: {
    amountMinor: number;
    currency: string;
    referenceId: string;
    description: string;
    notes: Record<string, string>;
    expireBy: number;
  }): Promise<RazorpayPaymentLink> {
    const response = await this.request(`${this.apiBaseUrl}/payment_links`, {
      method: "POST",
      headers: {
        authorization: `Basic ${Buffer.from(`${this.keyId}:${this.keySecret}`).toString("base64")}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        amount: input.amountMinor,
        currency: input.currency,
        reference_id: input.referenceId,
        description: input.description,
        accept_partial: false,
        reminder_enable: false,
        notify: { sms: false, email: false },
        expire_by: input.expireBy,
        notes: input.notes,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const body = await response.json().catch(() => null) as RazorpayPaymentLink | { error?: { description?: string } } | null;
    if (!response.ok || !body || !("id" in body) || !body.id || !body.short_url) {
      const message = body && "error" in body ? body.error?.description : undefined;
      throw new Error(`Razorpay payment-link creation failed${message ? `: ${message}` : ` (HTTP ${response.status})`}`);
    }
    if (body.amount !== input.amountMinor || body.currency.toUpperCase() !== input.currency.toUpperCase() || body.reference_id !== input.referenceId) {
      throw new Error("Razorpay returned a payment link that does not match the requested amount, currency and reference.");
    }
    const url = new URL(body.short_url);
    if (url.protocol !== "https:" || !["rzp.io", "razorpay.com"].some(host => url.hostname === host || url.hostname.endsWith(`.${host}`))) {
      throw new Error("Razorpay returned an untrusted payment URL.");
    }
    return body;
  }

  verifyWebhook(rawBody: Buffer, signature: string, secret: string): boolean {
    if (!Buffer.isBuffer(rawBody) || rawBody.length > 64 * 1024 || secret.length < 16 || !/^[a-f0-9]{64}$/i.test(signature)) return false;
    const expected = createHmac("sha256", secret).update(rawBody).digest();
    const supplied = Buffer.from(signature, "hex");
    return supplied.length === expected.length && timingSafeEqual(supplied, expected);
  }
}
