import { randomUUID } from "node:crypto";
import express, { type ErrorRequestHandler } from "express";
import request from "supertest";

const databaseUrl = process.env.PHASE2_ACCEPTANCE_DATABASE_URL;
if (!databaseUrl) throw new Error("PHASE2_ACCEPTANCE_DATABASE_URL must point to a disposable database using a restricted non-owner, non-superuser, NOBYPASSRLS role");
process.env.DATABASE_URL = databaseUrl;
process.env.JWT_ACCESS_SECRET = randomUUID() + randomUUID();
process.env.MFA_ENABLED = "false";
process.env.NOTIFICATION_EMAIL_PROVIDER_URL = "https://mail.example.invalid/send";
process.env.NOTIFICATION_EMAIL_PROVIDER_TOKEN = "phase2-acceptance-provider-token";
process.env.NOTIFICATION_EMAIL_FROM = "noreply@example.invalid";
process.env.ORGANIZATION_ADMIN_INVITATION_BASE_URL = "https://admin.example.invalid";

const [{ prisma }, { organizationRouter }, { schoolConfigRouter }, { curriculumRouter }, { teacherTimetableRouter }, { parentRouter }, { financeConfigurationRouter }, { issueAccessToken }, { withTenantContext }, { hasOrganizationAdminAccess }, { hasSchoolPermission }] = await Promise.all([
  import("../../src/lib/prisma.js"),
  import("../../src/modules/organizations/organization.routes.js"),
  import("../../src/modules/schools/school-config.routes.js"),
  import("../../src/modules/curriculum/curriculum.routes.js"),
  import("../../src/modules/staff/teacher-timetable.routes.js"),
  import("../../src/modules/parents/parent.routes.js"),
  import("../../src/modules/finance/finance-configuration.routes.js"),
  import("../../src/modules/auth/tokens.js"),
  import("../../src/modules/auth/tenant-context.js"),
  import("../../src/modules/organizations/organization.authorization.js"),
  import("../../src/modules/auth/school-permissions.js")
]);

const userId = `p2-owner-${randomUUID()}`;
const sessionId = `p2-session-${randomUUID()}`;
const email = `p2-${randomUUID()}@example.invalid`;
const invitedUserId = `p2-invitee-${randomUUID()}`;
const invitedSessionId = `p2-invitee-session-${randomUUID()}`;
const invitedEmail = `p2-invitee-${randomUUID()}@example.invalid`;
const orgSlug = `phase2-${randomUUID().slice(0, 12)}`;
const schoolCode = `P2-${randomUUID().slice(0, 8).toUpperCase()}`;
const schoolCode2 = `P2-${randomUUID().slice(0, 8).toUpperCase()}`;
const app = express();
app.use(express.json());
app.use("/api/v1/organizations", organizationRouter);
app.use("/api/v1/schools", schoolConfigRouter);
app.use("/api/v1/curriculum", curriculumRouter);
app.use("/api/v1", teacherTimetableRouter);
app.use("/api/v1", parentRouter);
app.use("/api/v1/finance", financeConfigurationRouter);
const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  const status = typeof error === "object" && error !== null && "status" in error ? Number(error.status) : 500;
  return res.status(status >= 400 && status <= 599 ? status : 500).json({ error: error instanceof Error ? error.message : "Request failed" });
};
app.use(errorHandler);
const token = await issueAccessToken({ sub: userId, sessionId });

const report = (label: string, passed: boolean) => {
  console.log(`${passed ? "PASS" : "FAIL"} ${label}`);
  if (!passed) throw new Error(`Phase 2 acceptance failed: ${label}`);
};

try {
  await prisma.user.create({ data: { id: userId, email, displayName: "Phase 2 Acceptance Owner", passwordHash: "unused-acceptance-password-hash" } });
  await prisma.userSession.create({ data: { id: sessionId, userId, refreshTokenHash: randomUUID(), expiresAt: new Date(Date.now() + 60 * 60 * 1000) } });

  const created = await request(app).post("/api/v1/organizations/onboard")
    .set("Authorization", `Bearer ${token}`)
    .send({ organizationName: "Phase 2 Acceptance Organization", organizationSlug: orgSlug, schoolName: "Phase 2 Acceptance School", schoolCode, country: "IN", timezone: "Asia/Kolkata", planKey: "STARTER" });
  report("authenticated owner can create a tenant, first school, and trial via the production route", created.status === 201);
  const { organization, school, subscription } = created.body.data as { organization: { id: string }; school: { id: string }; subscription: { id: string; status: string; planKey: string; trialEndsAt: string } };
  report("onboarding atomically attaches the requested eligible trial plan", subscription.status === "TRIALING" && subscription.planKey === "STARTER" && Date.parse(subscription.trialEndsAt) > Date.now());
  report("new owner receives active organization administration access", await hasOrganizationAdminAccess(userId, organization.id));
  report("new owner receives school settings and academic configuration permissions", await hasSchoolPermission(userId, organization.id, school.id, "school.settings.manage") && await hasSchoolPermission(userId, organization.id, school.id, "academics.manage"));

  await prisma.user.create({ data: { id: invitedUserId, email: invitedEmail, displayName: "Phase 2 Acceptance Invitee", passwordHash: "unused-acceptance-password-hash" } });
  await prisma.userSession.create({ data: { id: invitedSessionId, userId: invitedUserId, refreshTokenHash: randomUUID(), expiresAt: new Date(Date.now() + 60 * 60 * 1000) } });
  const originalFetch = globalThis.fetch;
  let invitationToken = "";
  globalThis.fetch = async (_input, init) => {
    const payload = JSON.parse(String(init?.body)) as { variables: { invitationUrl: string } };
    invitationToken = new URLSearchParams(new URL(payload.variables.invitationUrl).hash.slice(1)).get("token") ?? "";
    return new Response(null, { status: 202 });
  };
  const inviteResponse = await request(app).post(`/api/v1/organizations/${organization.id}/invitations`).set("Authorization", `Bearer ${token}`)
    .send({ email: invitedEmail, roleKey: "SCHOOL_ADMIN", schoolId: school.id });
  globalThis.fetch = originalFetch;
  report("organization administrator can send a school invitation without exposing its token", inviteResponse.status === 202 && inviteResponse.body.data?.status === "SENT" && !JSON.stringify(inviteResponse.body).includes(invitationToken) && invitationToken.length >= 32);
  const inviteeToken = await issueAccessToken({ sub: invitedUserId, sessionId: invitedSessionId });
  const acceptedInvitation = await request(app).post("/api/v1/organizations/invitations/accept").set("Authorization", `Bearer ${inviteeToken}`).send({ token: invitationToken });
  const discoveredSchools = await request(app).get("/api/v1/organizations/me/schools").set("Authorization", `Bearer ${inviteeToken}`);
  if (acceptedInvitation.status !== 200 || !discoveredSchools.body.data?.some((item: { school: { id: string } }) => item.school.id === school.id)) console.log("Invitation acceptance response:", acceptedInvitation.status, acceptedInvitation.body.error, discoveredSchools.status, discoveredSchools.body.error, invitationToken.length);
  report("invited school administrator can accept once and discover the authorized school", acceptedInvitation.status === 200 && acceptedInvitation.body.data?.accepted === true && discoveredSchools.body.data?.some((item: { school: { id: string } }) => item.school.id === school.id) && await hasSchoolPermission(invitedUserId, organization.id, school.id, "school.settings.manage"));

  const readiness = await request(app).get(`/api/v1/schools/${organization.id}/${school.id}/readiness`).set("Authorization", `Bearer ${token}`);
  const checks = readiness.body.data?.checks as Array<{ key: string; complete: boolean; prerequisites: string[] }>;
  const subscriptionCheck = checks?.find(check => check.key === "subscription");
  const yearCheck = checks?.find(check => check.key === "academic-year");
  report("guided readiness sees trial entitlement and gates academic-year setup", readiness.status === 200 && subscriptionCheck?.complete === true && yearCheck?.complete === false && yearCheck.prerequisites.includes("subscription"));

  const schoolPath = `/api/v1/schools/${organization.id}/${school.id}`;
  const curriculumPath = `/api/v1/curriculum/${organization.id}/${school.id}`;
  const operationsPath = `/api/v1/${organization.id}/${school.id}`;
  const feeConfiguration = await request(app).put(`/api/v1/finance/${organization.id}/${school.id}/configuration`).set("Authorization", `Bearer ${token}`)
    .send({ currency: "INR", feeCategories: [{ code: "TUITION", label: "Tuition Fee", active: true }], paymentMethods: [{ code: "CASH", label: "Cash", enabled: true }], invoicePrefix: "INV", receiptPrefix: "RCT", requireReferenceForNonCash: true });
  if (feeConfiguration.status !== 200) console.log("Fee configuration response:", feeConfiguration.status, feeConfiguration.body.error);
  report("school fee categories can be configured before publishing fee structures", feeConfiguration.status === 200);
  const blockedYear = await request(app).post(`${schoolPath}/academic-years`).set("Authorization", `Bearer ${token}`)
    .send({ name: "2026–27", code: "2026-27", startsOn: "2026-04-01", endsOn: "2027-03-31", makeCurrent: true });
  const blockedCalendar = await request(app).post(`${schoolPath}/calendars`).set("Authorization", `Bearer ${token}`)
    .send({ name: "Main Calendar", isDefault: true });
  report("configuration writes enforce setup prerequisites at the API boundary", blockedYear.status === 409 && blockedCalendar.status === 409);

  const savedProfile = await request(app).put(`${schoolPath}/profile`).set("Authorization", `Bearer ${token}`)
    .send({ legalName: "Phase 2 Acceptance School Trust", displayName: "Phase 2 Acceptance School", city: "Bengaluru", state: "Karnataka", countryCode: "IN", timezone: "Asia/Kolkata", currency: "INR", dateFormat: "DD-MM-YYYY", weekStartsOn: 1 });
  const savedYear = await request(app).post(`${schoolPath}/academic-years`).set("Authorization", `Bearer ${token}`)
    .send({ name: "2026–27", code: "2026-27", startsOn: "2026-04-01", endsOn: "2027-03-31", makeCurrent: true });
  report("school profile and entitled current academic year persist through API writes", savedProfile.status === 200 && savedYear.status === 201);
  const yearId = savedYear.body.data?.id as string;
  const savedBoard = await request(app).put(`${curriculumPath}/board`).set("Authorization", `Bearer ${token}`)
    .send({ boardKey: "CBSE", jurisdictionCountry: "IN", effectiveFrom: "2026-04-01" });
  const savedGrade = await request(app).post(`${curriculumPath}/grades`).set("Authorization", `Bearer ${token}`)
    .send({ code: "G1", name: "Grade 1", sequence: 1, stage: "PRIMARY" });
  const savedRoom = await request(app).post(`${operationsPath}/timetable/rooms`).set("Authorization", `Bearer ${token}`)
    .send({ code: "ROOM-01", name: "Primary Classroom", roomType: "CLASSROOM", capacity: 30 });
  const gradeId = savedGrade.body.data?.id as string;
  const savedFeeDraft = await request(app).post(`${operationsPath}/parents/fee-structures`).set("Authorization", `Bearer ${token}`)
    .send({ code: "P2-2026-TUITION", name: "2026–27 Tuition", academicYearId: yearId, gradeLevelId: gradeId, currency: "INR", components: [{ name: "Tuition", categoryCode: "TUITION", amount: 12000, frequency: "ANNUAL", mandatory: true }] });
  const feeStructureId = savedFeeDraft.body.data?.id as string;
  const publishedFee = await request(app).post(`${operationsPath}/parents/fee-structures/${feeStructureId}/publish`).set("Authorization", `Bearer ${token}`);
  if (savedBoard.status !== 200 || savedGrade.status !== 201 || savedRoom.status !== 201 || savedFeeDraft.status !== 201 || publishedFee.status !== 200) {
    console.log("Readiness setup response statuses:", { board: savedBoard.status, boardError: savedBoard.body.error, grade: savedGrade.status, gradeError: savedGrade.body.error, room: savedRoom.status, roomError: savedRoom.body.error, fee: savedFeeDraft.status, feeError: savedFeeDraft.body.error, publish: publishedFee.status, publishError: publishedFee.body.error });
  }
  report("board, grade, classroom, and published fee readiness can be completed through their APIs", savedBoard.status === 200 && savedGrade.status === 201 && savedRoom.status === 201 && savedFeeDraft.status === 201 && publishedFee.status === 200);
  const savedTerm = await request(app).post(`${schoolPath}/academic-years/${yearId}/terms`).set("Authorization", `Bearer ${token}`)
    .send({ name: "Term One", code: "T1", termType: "TERM", sequence: 1, startsOn: "2026-04-01", endsOn: "2026-09-30" });
  const savedCalendar = await request(app).post(`${schoolPath}/calendars`).set("Authorization", `Bearer ${token}`)
    .send({ name: "Main Calendar", academicYearId: yearId, isDefault: true });
  report("active academic terms and calendar are persisted against the selected year", savedTerm.status === 201 && savedCalendar.status === 201);
  const calendarId = savedCalendar.body.data?.id as string;
  const savedEvent = await request(app).post(`${schoolPath}/calendars/${calendarId}/events`).set("Authorization", `Bearer ${token}`)
    .send({ title: "Founders Day", eventType: "SCHOOL_EVENT", startsAt: "2026-12-25T09:00:00+05:30", endsAt: "2026-12-25T10:00:00+05:30", isAllDay: false });
  const savedWorkingDays = await request(app).put(`${schoolPath}/working-days`).set("Authorization", `Bearer ${token}`)
    .send(Array.from({ length: 7 }, (_, dayOfWeek) => ({ dayOfWeek, isWorkingDay: dayOfWeek < 5, ...(dayOfWeek < 5 ? { opensAt: "08:00", closesAt: "15:00" } : {}) })));
  const savedPolicies = await request(app).put(`${schoolPath}/policies`).set("Authorization", `Bearer ${token}`)
    .send({ attendance: { lateAfterMinutes: 15, allowHalfDay: true, requireReasonForAbsence: false }, grading: { gradingScale: "PERCENTAGE", passingPercentage: 35, decimalPlaces: 0 } });
  report("calendar event, working days, and attendance/grading policies persist through API writes", savedEvent.status === 201 && savedWorkingDays.status === 200 && savedPolicies.status === 200);
  const completedReadiness = await request(app).get(`${schoolPath}/readiness`).set("Authorization", `Bearer ${token}`);
  const completedChecks = completedReadiness.body.data?.checks as Array<{ key: string; complete: boolean }>;
  const completedKeys = new Set(completedChecks?.filter(check => check.complete).map(check => check.key));
  report("readiness reflects persisted configuration rather than wizard clicks", ["profile", "subscription", "board-profile", "academic-year", "terms", "grade-levels", "rooms", "fee-structures", "calendar", "working-days", "attendance-policy", "grading-policy"].every(key => completedKeys.has(key)));

  await withTenantContext(prisma, { organizationId: organization.id, schoolId: school.id, userId }, tx => tx.organizationSubscription.updateMany({ where: { organizationId: organization.id, status: "TRIALING" }, data: { status: "CANCELED" } }));
  const revokedEntitlementWrite = await request(app).post(`${schoolPath}/academic-years/${yearId}/terms`).set("Authorization", `Bearer ${token}`)
    .send({ name: "Term Two", code: "T2", termType: "TERM", sequence: 2, startsOn: "2026-10-01", endsOn: "2027-03-31" });
  await withTenantContext(prisma, { organizationId: organization.id, schoolId: school.id, userId }, tx => tx.organizationSubscription.updateMany({ where: { organizationId: organization.id, status: "CANCELED" }, data: { status: "TRIALING" } }));
  report("academic setup writes are denied immediately when subscription entitlement is revoked", revokedEntitlementWrite.status === 402);

  const mainCampusResponse = await request(app).post(`${schoolPath}/campus-registry`).set("Authorization", `Bearer ${token}`)
    .send({ campusCode: "MAIN", name: "Main Campus", status: "ACTIVE", isMain: true });
  const childCampusResponse = await request(app).post(`${schoolPath}/campus-registry`).set("Authorization", `Bearer ${token}`)
    .send({ campusCode: "NORTH", name: "North Campus", status: "ACTIVE", isMain: false });
  report("school owner can persist a main campus and additional campus", mainCampusResponse.status === 201 && childCampusResponse.status === 201);
  const mainCampusId = mainCampusResponse.body.data?.id as string;
  const childCampusId = childCampusResponse.body.data?.id as string;
  const mainInheritance = await request(app).put(`${schoolPath}/campus-inheritance/${mainCampusId}`).set("Authorization", `Bearer ${token}`)
    .send({ configDocument: { format: "school-saas-campus-overrides", version: 1, campusId: mainCampusId, parentCampusId: null, inheritedScopes: ["profile"], overrides: { profile: { city: "Root Campus City" } } } });
  const childInheritance = await request(app).put(`${schoolPath}/campus-inheritance/${childCampusId}`).set("Authorization", `Bearer ${token}`)
    .send({ configDocument: { format: "school-saas-campus-overrides", version: 1, campusId: childCampusId, parentCampusId: mainCampusId, inheritedScopes: ["profile"], overrides: { profile: { displayName: "North Campus School" } } } });
  const effectiveCampus = await request(app).get(`${schoolPath}/campus-config/effective/${childCampusId}`).set("Authorization", `Bearer ${token}`);
  const proposedCycle = await request(app).put(`${schoolPath}/campus-inheritance/${mainCampusId}`).set("Authorization", `Bearer ${token}`)
    .send({ configDocument: { format: "school-saas-campus-overrides", version: 1, campusId: mainCampusId, parentCampusId: childCampusId, inheritedScopes: [], overrides: {} } });
  if (mainInheritance.status !== 200 || childInheritance.status !== 200 || effectiveCampus.status !== 200 || proposedCycle.status !== 409 || effectiveCampus.body.data?.profile?.city !== "Root Campus City" || effectiveCampus.body.data?.profile?.displayName !== "North Campus School") {
    console.log("Campus acceptance response statuses:", { main: mainInheritance.status, child: childInheritance.status, effective: effectiveCampus.status, cycle: proposedCycle.status, effectiveData: effectiveCampus.body.data, effectiveError: effectiveCampus.body.error, cycleError: proposedCycle.body.error });
  }
  report("campus inheritance persists, resolves parent-to-child settings, and rejects cycles", mainInheritance.status === 200 && childInheritance.status === 200 && effectiveCampus.status === 200 && effectiveCampus.body.data?.profile?.city === "Root Campus City" && effectiveCampus.body.data?.profile?.displayName === "North Campus School" && proposedCycle.status === 409);

  const atPlanLimit = await request(app).post(`/api/v1/organizations/${organization.id}/schools`).set("Authorization", `Bearer ${token}`)
    .send({ name: "Second Phase 2 School", code: schoolCode2, timezone: "Asia/Kolkata" });
  report("school creation enforces the selected plan school limit", atPlanLimit.status === 409 && atPlanLimit.body.limit === 1);

  const invalidPlan = await request(app).post("/api/v1/organizations/onboard").set("Authorization", `Bearer ${token}`)
    .send({ organizationName: "Invalid Plan Organization", organizationSlug: `${orgSlug}-bad`, schoolName: "Invalid Plan School", schoolCode: schoolCode2, planKey: "NO_SUCH_PLAN" });
  report("unknown plan is rejected without partially provisioning a tenant", invalidPlan.status === 400);

  const duplicate = await request(app).post("/api/v1/organizations/onboard").set("Authorization", `Bearer ${token}`)
    .send({ organizationName: "Duplicate Organization", organizationSlug: orgSlug, schoolName: "Duplicate School", schoolCode: `P2-${randomUUID().slice(0, 8).toUpperCase()}`, planKey: "STARTER" });
  report("duplicate tenant slug returns a recoverable conflict", duplicate.status === 409);

  const wrongScope = await withTenantContext(prisma, { organizationId: `${organization.id}-other`, schoolId: `${school.id}-other`, userId }, tx => tx.school.findFirst({ where: { id: school.id } }));
  report("new school is invisible under another tenant context", wrongScope === null);

  const audit = await withTenantContext(prisma, { organizationId: organization.id, schoolId: school.id, userId }, tx => tx.auditLog.findFirst({ where: { action: "organization.onboarded", resourceId: organization.id } }));
  report("onboarding audit records the selected plan and new tenant", audit?.metadata !== null && typeof audit?.metadata === "object" && "planKey" in audit.metadata && audit.metadata.planKey === "STARTER");
  console.log("P591 Phase 2 restricted-role onboarding acceptance: PASS");
} finally {
  await prisma.userSession.deleteMany({ where: { id: sessionId } }).catch(() => undefined);
  await prisma.user.deleteMany({ where: { id: userId } }).catch(() => undefined);
  await prisma.userSession.deleteMany({ where: { id: invitedSessionId } }).catch(() => undefined);
  await prisma.user.deleteMany({ where: { id: invitedUserId } }).catch(() => undefined);
  await prisma.$disconnect();
}
