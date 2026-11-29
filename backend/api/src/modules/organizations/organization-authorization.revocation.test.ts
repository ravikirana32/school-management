import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  membershipActive: true,
  organizationAdminAssignment: true,
  schoolAdminAssignment: true,
  membershipReads: 0,
  assignmentReads: 0
}));

vi.mock("../../lib/prisma.js", () => ({ prisma: {} }));
vi.mock("../auth/tenant-context.js", () => ({
  withTenantContext: async (_prisma: unknown, _scope: unknown, work: (tx: unknown) => unknown) => work({
    organizationMembership: { findFirst: async () => {
      state.membershipReads += 1;
      return state.membershipActive ? { id: "membership-1" } : null;
    } },
    schoolMembership: { findFirst: async () => {
      state.membershipReads += 1;
      return state.membershipActive ? { id: "membership-1" } : null;
    } },
    role: { findFirst: async ({ where }: { where: { key: string } }) => ({ id: `${where.key}-id` }) },
    userRoleAssignment: { findFirst: async ({ where }: { where: { scopeType: string; roleId?: { in?: string[] } } }) => {
      state.assignmentReads += 1;
      return where.scopeType === "ORGANIZATION"
        ? state.organizationAdminAssignment ? { id: "org-assignment" } : null
        : state.schoolAdminAssignment ? { id: "school-assignment" } : null;
    } }
  })
}));

import { hasOrganizationAdminAccess, hasSchoolAdminAccess } from "./organization.authorization.js";

describe("organization admin authorization reflects live membership and role assignments", () => {
  beforeEach(() => {
    state.membershipActive = true;
    state.organizationAdminAssignment = true;
    state.schoolAdminAssignment = true;
    state.membershipReads = 0;
    state.assignmentReads = 0;
  });

  it("denies organization admin access immediately after membership revocation", async () => {
    expect(await hasOrganizationAdminAccess("org-admin-1", "org-a")).toBe(true);
    state.membershipActive = false;
    expect(await hasOrganizationAdminAccess("org-admin-1", "org-a")).toBe(false);
    expect(state.membershipReads).toBe(2);
    expect(state.assignmentReads).toBe(1);
  });

  it("denies organization admin access immediately after role assignment removal", async () => {
    expect(await hasOrganizationAdminAccess("org-admin-1", "org-a")).toBe(true);
    state.organizationAdminAssignment = false;
    expect(await hasOrganizationAdminAccess("org-admin-1", "org-a")).toBe(false);
    expect(state.assignmentReads).toBe(2);
  });

  it("denies school admin access immediately after membership or assignment changes", async () => {
    expect(await hasSchoolAdminAccess("school-admin-1", "org-a", "school-a")).toBe(true);
    state.schoolAdminAssignment = false;
    expect(await hasSchoolAdminAccess("school-admin-1", "org-a", "school-a")).toBe(false);
    state.schoolAdminAssignment = true;
    state.membershipActive = false;
    expect(await hasSchoolAdminAccess("school-admin-1", "org-a", "school-a")).toBe(false);
  });
});
