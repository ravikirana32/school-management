import { describe, expect, it } from "vitest";
import { normalizeAdmissionDocumentDisplayName } from "./admission-document-upload-policy.js";

describe("normalizeAdmissionDocumentDisplayName", () => {
  it("replaces path separators and control characters", () => {
    expect(normalizeAdmissionDocumentDisplayName(" Student/medical\\record\u0001.pdf "))
      .toBe("Student-medical-record-.pdf");
  });
});
