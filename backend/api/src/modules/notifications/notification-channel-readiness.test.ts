import { describe, expect, it } from "vitest";
import { getNotificationChannelReadiness } from "./notification-channel-readiness.js";

describe("notification channel readiness", () => {
  it("reports in-app as available and unconfigured channels as unavailable", () => {
    const readiness = getNotificationChannelReadiness({});

    expect(readiness.IN_APP.available).toBe(true);
    expect(readiness.EMAIL.available).toBe(false);
    expect(readiness.PUSH.available).toBe(false);
    expect(readiness.EMAIL.reason).toBeTruthy();
  });

  it("accepts a configured HTTPS email provider", () => {
    const readiness = getNotificationChannelReadiness({
      emailProviderUrl: "https://provider.example/send",
      emailProviderToken: "token",
      emailFrom: "school@example.org",
    });

    expect(readiness.EMAIL.available).toBe(true);
    expect(readiness.EMAIL.reason).toBeNull();
  });

  it("rejects an insecure email provider URL", () => {
    const readiness = getNotificationChannelReadiness({
      emailProviderUrl: "http://provider.example/send",
      emailProviderToken: "token",
      emailFrom: "school@example.org",
    });

    expect(readiness.EMAIL.available).toBe(false);
  });
});
