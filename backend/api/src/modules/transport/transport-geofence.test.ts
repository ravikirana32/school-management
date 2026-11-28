import { describe, expect, it } from "vitest";
import { isWithinGeofence, haversineMeters } from "./transport-geofence.js";

describe("transport geofence helpers", () => {
  const origin = { latitude: 12.9716, longitude: 77.5946 };

  it("returns zero distance for identical points", () => {
    expect(haversineMeters(origin, origin)).toBeLessThanOrEqual(0.001);
  });

  it("accepts a point inside the configured radius", () => {
    expect(
      isWithinGeofence(origin, { latitude: 12.9717, longitude: 77.5946 }, 150),
    ).toBe(true);
  });

  it("rejects distant points and nonpositive radii", () => {
    expect(
      isWithinGeofence(origin, { latitude: 13.02, longitude: 77.62 }, 150),
    ).toBe(false);
    expect(
      isWithinGeofence(origin, { latitude: 12.9717, longitude: 77.5946 }, 0),
    ).toBe(false);
  });
});
