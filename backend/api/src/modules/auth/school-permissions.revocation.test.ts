import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  membershipActive: true,
  assignments: [{ roleId: "teacher-role" }],
  permissionKeys: ["attendance.read"],
  membershipReads: 0,
  assignmentReads: 0,
  permissionReads: 0,
  scopes: [] as Array<{ organizationId: string; schoolId?: string; userId?: string }>
}));

vi.mock("../../lib/prisma.js", () => ({ prisma: {} }));
vi.mock("./tenant-context.js", () => ({
  withTenantContext: async (_prisma: unknown, scope: typeof state.scopes[number], work: (tx: unknown) => unknown) => {
    state.scopes.push(scope);
    return work({
      schoolMembership: { findFirst: async () => {
        state.membershipReads += 1;
        return state.membershipActive ? { id: "membership-1" } : null;
      } },
      userRoleAssignment: { findMany: async () => {
        state.assignmentReads += 1;
        return state.assignments;
      } },
      rolePermission: { findMany: async () => {
        state.permissionReads += 1;
        return state.permissionKeys.map(key => ({ permission: { key } }));
      } }
    });
  }
}));

import { getSchoolPermissions, hasSchoolPermission } from "./school-permissions.js";

describe("school authorization reflects membership and role changes on the next request", () => {
  beforeEach(() => {
    state.membershipActive = true;
    state.assignments = [{ roleId: "teacher-role" }];
    state.permissionKeys = ["attendance.read"];
    state.membershipReads = 0;
    state.assignmentReads = 0;
    state.permissionReads = 0;
    state.scopes = [];
  });

  it("denies the next permission check as soon as school membership is revoked", async () => {
    expect(await hasSchoolPermission("teacher-1", "org-a", "school-a", "attendance.read")).toBe(true);
    state.membershipActive = false;
    expect(await hasSchoolPermission("teacher-1", "org-a", "school-a", "attendance.read")).toBe(false);
    expect(state.membershipReads).toBe(2);
    expect(state.assignmentReads).toBe(1);
    expect(state.scopes).toEqual([
      { organizationId: "org-a", schoolId: "school-a", userId: "teacher-1" },
      { organizationId: "org-a", schoolId: "school-a", userId: "teacher-1" }
    ]);
  });

  it("uses the newly assigned role permissions on the next request", async () => {
    expect(await hasSchoolPermission("teacher-1", "org-a", "school-a", "attendance.read")).toBe(true);
    state.assignments = [{ roleId: "finance-role" }];
    state.permissionKeys = ["fees.read", "fees.manage"];

    expect(await hasSchoolPermission("teacher-1", "org-a", "school-a", "attendance.read")).toBe(false);
    expect(await hasSchoolPermission("teacher-1", "org-a", "school-a", "fees.manage")).toBe(true);
    expect(state.assignmentReads).toBe(3);
    expect(state.permissionReads).toBe(3);
  });

  it("returns no permissions after a role assignment is removed", async () => {
    expect((await getSchoolPermissions("teacher-1", "org-a", "school-a")).size).toBe(1);
    state.assignments = [];
    expect((await getSchoolPermissions("teacher-1", "org-a", "school-a")).size).toBe(0);
    expect(state.permissionReads).toBe(1);
  });
});
