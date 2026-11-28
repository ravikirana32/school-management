import { describe, expect, it } from "vitest";
import { omitProperties } from "./omit-properties.js";

describe("omitProperties", () => {
  it("omits selected keys from a copy without mutating the source", () => {
    const source = { id: "document-1", objectKey: "private/path", sizeBytes: 12 };

    expect(omitProperties(source, ["objectKey"])).toEqual({
      id: "document-1",
      sizeBytes: 12
    });
    expect(source.objectKey).toBe("private/path");
  });
});
