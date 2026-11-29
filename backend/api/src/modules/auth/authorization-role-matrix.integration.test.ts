import { describe, expect, it } from "vitest";
import { SCHOOL_PERMISSION_ROWS, SCHOOL_ROLE_ROWS } from "./authorization-seed-data.js";
import { hasPermission, type AuthorizationContext } from "./permissions.js";
import { matchesSchoolPermission } from "./school-permissions.js";

const actions = [...new Set(SCHOOL_PERMISSION_ROWS.map(([key]) => key))];
const schoolRoleFixtures = Object.fromEntries(SCHOOL_ROLE_ROWS.map(role => [role.key, {
  userId: `fixture-${role.key.toLowerCase()}`,
  organizationId: "org-1",
  schoolId: "school-1",
  permissions: new Set<string>(role.permissions)
}])) as Record<string, AuthorizationContext>;
const teacherPermissions = SCHOOL_ROLE_ROWS.find(role => role.key === "SCHOOL_TEACHER")!.permissions;
const financePermissions = SCHOOL_ROLE_ROWS.find(role => role.key === "SCHOOL_FINANCE")!.permissions;
const fixtures = {
  platformAdmin: { userId: "platform-admin-1", permissions: new Set<string>(), isPlatformAdmin: true },
  SCHOOL_ADMIN: { userId: "school-admin-1", organizationId: "org-1", schoolId: "school-1", permissions: new Set(actions) },
  ...schoolRoleFixtures,
  TEACHER: { userId: "teacher-alias-1", organizationId: "org-1", schoolId: "school-1", permissions: new Set<string>(teacherPermissions) },
  ACCOUNTANT: { userId: "accountant-alias-1", organizationId: "org-1", schoolId: "school-1", permissions: new Set<string>(financePermissions) }
} satisfies Record<string, AuthorizationContext>;

describe("seeded role-by-action authorization matrix", () => {
  it.each(Object.entries(fixtures))("matches the permission catalogue for %s", (role, fixture) => {
    const seededPermissions = role === "platformAdmin" || role === "SCHOOL_ADMIN"
      ? new Set(actions)
      : fixture.permissions;
    expect(actions.map(action => hasPermission(fixture, action))).toEqual(
      actions.map(action => seededPermissions.has(action))
    );
  });

  it("keeps school permission wildcards module-local", () => {
    expect(matchesSchoolPermission(["library.*"], "library.manage")).toBe(true);
    expect(matchesSchoolPermission(["library.*"], "fees.manage")).toBe(false);
  });

  it("accepts exact and global wildcard school permission keys", () => {
    expect(matchesSchoolPermission(["fees.read"], "fees.read")).toBe(true);
    expect(matchesSchoolPermission(["*"], "transport.manage")).toBe(true);
  });

  it("keeps platform-only actions out of the school permission catalogue", () => {
    expect(hasPermission(fixtures.platformAdmin, "system.audit.manage")).toBe(true);
    expect(hasPermission(fixtures.SCHOOL_ADMIN, "system.audit.manage")).toBe(false);
  });
});
