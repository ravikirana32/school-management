import { createHmac, timingSafeEqual } from "node:crypto";

export function verifyNotificationWebhookSignature(rawBody: Buffer, signature: string, secret: string, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (!Buffer.isBuffer(rawBody) || !secret || secret.length < 32 || typeof signature !== "string") return false;
  const parts: Record<string, string> = {};
  for (const segment of signature.split(",")) {
    const separator = segment.indexOf("=");
    if (separator <= 0 || separator === segment.length - 1) return false;
    const key = segment.slice(0, separator).trim();
    const value = segment.slice(separator + 1).trim();
    if (!key || !value || Object.hasOwn(parts, key)) return false;
    parts[key] = value;
  }
  if (Object.keys(parts).length !== 2 || !Object.hasOwn(parts, "t") || !Object.hasOwn(parts, "v1")) return false;
  const timestampText = parts.t;
  const signatureHex = parts.v1;
  if (!timestampText || !signatureHex || !/^\d{1,12}$/.test(timestampText) || !/^[a-f0-9]{64}$/i.test(signatureHex)) return false;
  const timestamp = Number(timestampText);
  if (!Number.isSafeInteger(timestamp) || Math.abs(nowSeconds - timestamp) > 300) return false;
  const expected = createHmac("sha256", secret).update(`${timestamp}.`).update(rawBody).digest();
  const supplied = Buffer.from(signatureHex, "hex");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}
