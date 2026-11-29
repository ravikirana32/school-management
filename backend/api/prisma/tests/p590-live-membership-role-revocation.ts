import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";

const databaseUrl = process.env.PHASE1_LIVE_DATABASE_URL;
if (!databaseUrl) throw new Error("PHASE1_LIVE_DATABASE_URL must point to a disposable Phase 1 database with restricted-role fixtures");
process.env.DATABASE_URL = databaseUrl;
process.env.JWT_ACCESS_SECRET = randomUUID() + randomUUID();
process.env.MFA_ENABLED = "false";

const [{ prisma }, { withTenantContext }, { hasActiveSchoolMembership }, { hasSchoolPermission }] = await Promise.all([
  import("../../src/lib/prisma.js"),
  import("../../src/modules/auth/tenant-context.js"),
  import("../../src/modules/schools/school-config.authorization.js"),
  import("../../src/modules/auth/school-permissions.js")
]);
const [{ authenticate }, { issueAccessToken }] = await Promise.all([
  import("../../src/modules/auth/auth.middleware.js"),
  import("../../src/modules/auth/tokens.js")
]);

const organizationId = "phase1-org-a";
const schoolId = "phase1-school-a";
const suffix = randomUUID().replaceAll("-", "");
const userId = `p1-live-user-${suffix}`;
const readPermissionId = `p1-live-read-${suffix}`;
const feePermissionId = `p1-live-fees-${suffix}`;
const teacherRoleId = `p1-live-teacher-${suffix}`;
const financeRoleId = `p1-live-finance-${suffix}`;
const membershipId = `p1-live-membership-${suffix}`;
const teacherAssignmentId = `p1-live-teacher-assignment-${suffix}`;
const financeAssignmentId = `p1-live-finance-assignment-${suffix}`;
const tenantScope = { organizationId, schoolId, userId };
let userCreated = false;
let permissionsCreated = false;
let rolesCreated = false;
let liveSessionId: string | undefined;

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

try {
  await prisma.user.create({ data: {
    id: userId,
    email: `${userId}@example.invalid`,
    passwordHash: "phase1-live-acceptance-only",
    displayName: "Phase 1 live acceptance"
  } });
  userCreated = true;

  await prisma.permission.createMany({ data: [
    { id: readPermissionId, key: `${userId}.attendance.read`, module: "attendance", action: "read" },
    { id: feePermissionId, key: `${userId}.fees.read`, module: "fees", action: "read" }
  ] });
  permissionsCreated = true;

  await withTenantContext(prisma, tenantScope, async tx => {
    await tx.role.createMany({ data: [
      { id: teacherRoleId, key: `${userId}_TEACHER`, name: "Phase 1 live teacher", scopeType: "SCHOOL", organizationId },
      { id: financeRoleId, key: `${userId}_FINANCE`, name: "Phase 1 live finance", scopeType: "SCHOOL", organizationId }
    ] });
    rolesCreated = true;
    await tx.rolePermission.createMany({ data: [
      { id: `p1-live-teacher-permission-${suffix}`, roleId: teacherRoleId, permissionId: readPermissionId },
      { id: `p1-live-finance-permission-${suffix}`, roleId: financeRoleId, permissionId: feePermissionId }
    ] });
    await tx.schoolMembership.create({ data: {
      id: membershipId, userId, organizationId, schoolId, status: "ACTIVE", joinedAt: new Date()
    } });
    await tx.userRoleAssignment.create({ data: {
      id: teacherAssignmentId, userId, roleId: teacherRoleId, scopeType: "SCHOOL", organizationId, schoolId
    } });
  });

  assert(await hasActiveSchoolMembership(userId, organizationId, schoolId), "Active school membership was not accepted");
  assert(await hasSchoolPermission(userId, organizationId, schoolId, `${userId}.attendance.read`), "Teacher role permission was not accepted");
  assert(!await hasSchoolPermission(userId, organizationId, schoolId, `${userId}.fees.read`), "Teacher role received an unassigned finance permission");

  await withTenantContext(prisma, tenantScope, tx => tx.schoolMembership.update({ where: { id: membershipId }, data: { status: "SUSPENDED" } }));
  assert(!await hasActiveSchoolMembership(userId, organizationId, schoolId), "Membership suspension did not take effect on the next check");
  assert(!await hasSchoolPermission(userId, organizationId, schoolId, `${userId}.attendance.read`), "Suspended member retained permissions");

  await withTenantContext(prisma, tenantScope, async tx => {
    await tx.schoolMembership.update({ where: { id: membershipId }, data: { status: "ACTIVE" } });
    await tx.userRoleAssignment.delete({ where: { id: teacherAssignmentId } });
    await tx.userRoleAssignment.create({ data: {
      id: financeAssignmentId, userId, roleId: financeRoleId, scopeType: "SCHOOL", organizationId, schoolId
    } });
  });
  assert(!await hasSchoolPermission(userId, organizationId, schoolId, `${userId}.attendance.read`), "Removed teacher role permission remained active");
  assert(await hasSchoolPermission(userId, organizationId, schoolId, `${userId}.fees.read`), "New finance role permission was not visible on the next check");

  const session = await prisma.userSession.create({ data: {
    userId,
    refreshTokenHash: `${userId}-refresh-hash`,
    expiresAt: new Date(Date.now() + 60_000)
  } });
  liveSessionId = session.id;
  const token = await issueAccessToken({ sub: userId, sessionId: session.id });
  const app = express();
  app.get("/protected", authenticate, (_req, res) => res.status(200).json({ ok: true }));
  assert((await request(app).get("/protected").set("Authorization", `Bearer ${token}`)).status === 200, "Active live session was rejected");
  await prisma.userSession.update({ where: { id: session.id }, data: { status: "REVOKED", revokedAt: new Date() } });
  const revokedResponse = await request(app).get("/protected").set("Authorization", `Bearer ${token}`);
  assert(revokedResponse.status === 401, "Session revocation did not deny the next authenticated request");
  console.log("P590 live membership, role, and session revocation acceptance: PASS (restricted database role)");
} finally {
  if (userCreated) {
    if (liveSessionId) await prisma.userSession.deleteMany({ where: { id: liveSessionId } }).catch(() => undefined);
    await withTenantContext(prisma, tenantScope, async tx => {
      await tx.userRoleAssignment.deleteMany({ where: { userId, organizationId, schoolId } });
      await tx.schoolMembership.deleteMany({ where: { id: membershipId } });
      if (rolesCreated) await tx.role.deleteMany({ where: { id: { in: [teacherRoleId, financeRoleId] } } });
    }).catch(() => undefined);
    if (permissionsCreated) await prisma.permission.deleteMany({ where: { id: { in: [readPermissionId, feePermissionId] } } }).catch(() => undefined);
    await prisma.user.delete({ where: { id: userId } }).catch(() => undefined);
  }
  await prisma.$disconnect();
}
