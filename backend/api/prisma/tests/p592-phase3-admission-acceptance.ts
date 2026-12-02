import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import express, { type ErrorRequestHandler, type Request } from "express";
import request from "supertest";

const databaseUrl = process.env.PHASE3_ACCEPTANCE_DATABASE_URL;
if (!databaseUrl) throw new Error("PHASE3_ACCEPTANCE_DATABASE_URL must point to a disposable PostgreSQL database using a restricted NOBYPASSRLS application role");
const objects = new Map<string, { body: Buffer; mimeType: string; documentId: string }>();
const field = (body: Buffer, boundary: string, name: string) => {
  const text = body.toString("latin1");
  const marker = `name="${name}"\r\n`;
  const start = text.indexOf(marker);
  if (start < 0) return "";
  const valueStart = text.indexOf("\r\n\r\n", start) + 4;
  return text.slice(valueStart, text.indexOf("\r\n", valueStart));
};
const objectKeyFromPath = (pathname: string) => decodeURIComponent(pathname.split("/").slice(2).join("/"));
const objectServer = createServer(async (req, res) => {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.from(chunk));
  const body = Buffer.concat(chunks);
  const key = objectKeyFromPath(new URL(req.url || "/", "http://localhost").pathname);
  if (req.method === "POST") {
    const contentType = String(req.headers["content-type"] || "");
    const boundary = contentType.split("boundary=")[1] || "";
    const text = body.toString("latin1");
    const fileMarker = 'filename="birth-certificate.pdf"';
    const fileHeader = text.indexOf(fileMarker);
    const dataStart = text.indexOf("\r\n\r\n", fileHeader) + 4;
    const dataEnd = text.lastIndexOf(`\r\n--${boundary}--`);
    if (!boundary || fileHeader < 0 || dataStart < 4 || dataEnd < dataStart) { res.writeHead(400).end(); return; }
    objects.set(field(body, boundary, "key"), {
      body: body.subarray(dataStart, dataEnd),
      mimeType: field(body, boundary, "Content-Type"),
      documentId: field(body, boundary, "x-amz-meta-document-id")
    });
    res.writeHead(204).end();
    return;
  }
  if (req.method === "HEAD") {
    const object = objects.get(key);
    if (!object) { res.writeHead(404, { "content-type": "application/xml" }).end("<Error><Code>NoSuchKey</Code></Error>"); return; }
    res.writeHead(200, { "content-length": String(object.body.length), "content-type": object.mimeType, "x-amz-meta-document-id": object.documentId }).end();
    return;
  }
  if (req.method === "PUT") {
    const copyHeader = String(req.headers["x-amz-copy-source"] || "");
    if (copyHeader) {
      const copySource = decodeURIComponent(copyHeader).replace(/^\//, "").split("/").slice(1).join("/");
      const source = objects.get(copySource);
      if (!source) { res.writeHead(404).end(); return; }
      objects.set(key, source);
      res.writeHead(200, { "content-type": "application/xml" }).end("<CopyObjectResult><ETag>\"phase3\"</ETag></CopyObjectResult>");
      return;
    }
    objects.set(key, { body, mimeType: String(req.headers["content-type"] || "application/octet-stream"), documentId: String(req.headers["x-amz-meta-document-id"] || "") });
    res.writeHead(200, { etag: "\"phase5\"" }).end();
    return;
  }
  if (req.method === "DELETE") { objects.delete(key); res.writeHead(204).end(); return; }
  res.writeHead(405).end();
});
await new Promise<void>(resolve => objectServer.listen(0, "127.0.0.1", resolve));
const storageAddress = objectServer.address();
if (!storageAddress || typeof storageAddress === "string") throw new Error("Could not start the Phase 3 private-object test server");

process.env.DATABASE_URL = databaseUrl;
process.env.JWT_ACCESS_SECRET = randomUUID() + randomUUID();
process.env.MFA_ENABLED = "false";
process.env.NODE_ENV = "test";
if (process.env.RUN_PHASE6_ACCEPTANCE === "true") {
  process.env.RAZORPAY_KEY_ID = "rzp_test_phase6_key";
  process.env.RAZORPAY_KEY_SECRET = "phase6-razorpay-test-secret";
  process.env.RAZORPAY_WEBHOOK_SECRET = "phase6-razorpay-webhook-test-secret";
}
process.env.PARENT_EMAIL_PROVIDER_URL = "https://mail.example.invalid/send";
process.env.PARENT_EMAIL_PROVIDER_TOKEN = "phase3-acceptance-provider-token";
process.env.PARENT_EMAIL_FROM = "noreply@example.invalid";
process.env.DOCUMENT_SCAN_WEBHOOK_SECRET = "phase3-acceptance-document-scan-secret-32-bytes-min";
process.env.PARENT_INVITE_ENCRYPTION_KEY = randomBytes(32).toString("base64");
process.env.S3_BUCKET = "phase3-admission-acceptance";
process.env.S3_REGION = "us-east-1";
process.env.S3_ENDPOINT = `http://127.0.0.1:${storageAddress.port}`;
process.env.S3_ACCESS_KEY_ID = "phase3-access-key";
process.env.S3_SECRET_ACCESS_KEY = "phase3-secret-key-for-local-test";
process.env.S3_FORCE_PATH_STYLE = "true";

const [{ prisma }, { organizationRouter }, { schoolConfigRouter }, { curriculumRouter }, { assessmentRouter }, { attendanceRouter }, { reportCardRouter }, { teacherTimetableRouter }, { admissionRouter }, { admissionPublicRouter }, { documentScanRouter }, { razorpaySchoolFeeWebhookRouter }, { hrRouter }, { payrollRouter }, { parentRouter }, { studentRouter }, { decryptInvitationPayload }, { issueAccessToken }, { withTenantContext }, { hasSchoolPermission }] = await Promise.all([
  import("../../src/lib/prisma.js"),
  import("../../src/modules/organizations/organization.routes.js"),
  import("../../src/modules/schools/school-config.routes.js"),
  import("../../src/modules/curriculum/curriculum.routes.js"),
  import("../../src/modules/assessments/assessment.routes.js"),
  import("../../src/modules/attendance/attendance.routes.js"),
  import("../../src/modules/report-cards/report-card.routes.js"),
  import("../../src/modules/staff/teacher-timetable.routes.js"),
  import("../../src/modules/admissions/admission.routes.js"),
  import("../../src/modules/admissions/admission.public.routes.js"),
  import("../../src/modules/documents/document.routes.js"),
  import("../../src/modules/billing/razorpay-school-fee-webhook.routes.js"),
  import("../../src/modules/hr/hr.routes.js"),
  import("../../src/modules/payroll/payroll.routes.js"),
  import("../../src/modules/parents/parent.routes.js"),
  import("../../src/modules/students/student.routes.js"),
  import("../../src/modules/parents/parent-invitations.js"),
  import("../../src/modules/auth/tokens.js"),
  import("../../src/modules/auth/tenant-context.js"),
  import("../../src/modules/auth/school-permissions.js")
]);

const ownerId = `p3-owner-${randomUUID()}`;
const ownerSessionId = `p3-session-${randomUUID()}`;
const ownerEmail = `p3-owner-${randomUUID()}@example.invalid`;
const deniedUserId = `p3-denied-${randomUUID()}`;
const deniedSessionId = `p3-denied-session-${randomUUID()}`;
let parentUserId = "";
const parentSessionId = `p3-parent-session-${randomUUID()}`;
const phase5UserIds: string[] = [];
const phase5SessionIds: string[] = [];
const phase7UserIds: string[] = [];
const phase7SessionIds: string[] = [];
let studentUserId = "";
const studentSessionId = `p4-student-session-${randomUUID()}`;
const applicantEmail = `p3-family-${randomUUID()}@example.invalid`;
const organizationSlug = `phase3-${randomUUID().slice(0, 12)}`;
const schoolCode = `P3-${randomUUID().slice(0, 8).toUpperCase()}`;
const app = express();
app.use(express.json({ verify: (req, _res, buffer) => { (req as Request & { rawBody?: Buffer }).rawBody = Buffer.from(buffer); } }));
app.use("/api/v1", admissionPublicRouter);
app.use("/api/v1", documentScanRouter);
app.use("/api/v1/webhooks/razorpay-school-fees", razorpaySchoolFeeWebhookRouter);
app.use("/api/v1", parentRouter);
app.use("/api/v1", hrRouter);
app.use("/api/v1", payrollRouter);
app.use("/api/v1/organizations", organizationRouter);
app.use("/api/v1/schools", schoolConfigRouter);
app.use("/api/v1/curriculum", curriculumRouter);
app.use("/api/v1", assessmentRouter);
app.use("/api/v1", attendanceRouter);
app.use("/api/v1", reportCardRouter);
app.use("/api/v1", teacherTimetableRouter);
app.use("/api/v1/parents", parentRouter);
app.use("/api/v1", admissionRouter);
app.use("/api/v1", studentRouter);
const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  const status = typeof error === "object" && error !== null && "status" in error ? Number(error.status) : 500;
  return res.status(status >= 400 && status <= 599 ? status : 500).json({ error: error instanceof Error ? error.message : "Request failed" });
};
app.use(errorHandler);
const ownerToken = await issueAccessToken({ sub: ownerId, sessionId: ownerSessionId });
let deliveredCode = "";
let fakeRazorpayPaymentLinkId = "";
const originalFetch = globalThis.fetch;
globalThis.fetch = async (_input, init) => {
  const url = String(_input);
  if (url.endsWith("/payment_links")) {
    const body = JSON.parse(String(init?.body)) as { amount: number; currency: string; reference_id: string };
    fakeRazorpayPaymentLinkId = `plink_${randomUUID().replaceAll("-", "")}`;
    return new Response(JSON.stringify({ id: fakeRazorpayPaymentLinkId, short_url: "https://rzp.io/i/p595", amount: body.amount, amount_paid: 0, currency: body.currency, reference_id: body.reference_id, status: "created" }), { status: 200, headers: { "content-type": "application/json" } });
  }
  const payload = JSON.parse(String(init?.body)) as { variables?: { verificationCode?: string } };
  deliveredCode = payload.variables?.verificationCode || "";
  return new Response(null, { status: 202 });
};
const api = `/api/v1`;
const report = (label: string, passed: boolean) => {
  console.log(`${passed ? "PASS" : "FAIL"} ${label}`);
  if (!passed) throw new Error(`Acceptance failed: ${label}`);
};

try {
  await prisma.user.create({ data: { id: ownerId, email: ownerEmail, displayName: "Phase 3 Acceptance Admin", passwordHash: "unused-acceptance-password-hash" } });
  await prisma.userSession.create({ data: { id: ownerSessionId, userId: ownerId, refreshTokenHash: randomUUID(), expiresAt: new Date(Date.now() + 60 * 60 * 1000) } });
  const created = await request(app).post(`${api}/organizations/onboard`).set("Authorization", `Bearer ${ownerToken}`).send({ organizationName: "Phase 3 Acceptance Organization", organizationSlug, schoolName: "Phase 3 Acceptance School", schoolCode, country: "IN", timezone: "Asia/Kolkata", planKey: "STARTER" });
  if (created.status !== 201) console.log("Organization onboarding response:", created.status, created.body.error, created.body.details);
  report("new tenant owner can create an admissions-enabled organization, school, and trial", created.status === 201);
  const { organization, school } = created.body.data as { organization: { id: string }; school: { id: string } };
  const schoolPath = `${api}/schools/${organization.id}/${school.id}`;
  const admissionPath = `${api}/${organization.id}/${school.id}/admissions`;
  const publicPath = `${api}/public/${organization.id}/${school.id}/admissions`;
  const profile = await request(app).put(`${schoolPath}/profile`).set("Authorization", `Bearer ${ownerToken}`).send({ legalName: "Phase 3 Acceptance School Trust", displayName: "Phase 3 Acceptance School", city: "Bengaluru", state: "Karnataka", countryCode: "IN", timezone: "Asia/Kolkata", currency: "INR", dateFormat: "DD-MM-YYYY", weekStartsOn: 1 });
  const yearResponse = await request(app).post(`${schoolPath}/academic-years`).set("Authorization", `Bearer ${ownerToken}`).send({ name: "2026–27", code: "2026-27", startsOn: "2026-04-01", endsOn: "2027-03-31", makeCurrent: true });
  const yearId = yearResponse.body.data?.id as string;
  const gradeResponse = await request(app).post(`${api}/curriculum/${organization.id}/${school.id}/grades`).set("Authorization", `Bearer ${ownerToken}`).send({ code: "P3G1", name: "Phase 3 Grade 1", sequence: 1, stage: "PRIMARY" });
  const gradeId = gradeResponse.body.data?.id as string;
  report("academic setup prerequisites for intake are persisted", profile.status === 200 && yearResponse.status === 201 && gradeResponse.status === 201);
  const policy = await request(app).put(`${admissionPath}/contact-verification-policy`).set("Authorization", `Bearer ${ownerToken}`).send({ requireEmailVerification: true });
  const rule = await request(app).put(`${admissionPath}/eligibility-rules`).set("Authorization", `Bearer ${ownerToken}`).send({ academicYearId: yearId, gradeLevelId: gradeId, boardCode: "ANY", requiredDocuments: [{ code: "BIRTH_CERTIFICATE", label: "Birth certificate" }], enabled: true });
  const capacity = await request(app).post(`${admissionPath}/capacities`).set("Authorization", `Bearer ${ownerToken}`).send({ academicYearId: yearId, gradeLevelId: gradeId, sectionName: "A", capacity: 1 });
  report("school can configure email verification, eligibility checklist, and a capacity-limited section", policy.status === 200 && rule.status === 200 && capacity.status === 201);

  const applicationResponse = await request(app).post(`${publicPath}/applications`).send({ academicYearId: yearId, gradeLevelId: gradeId, boardCode: "ANY", childFirstName: "Aarav", childLastName: "Acceptance", dateOfBirth: "2018-06-14", gender: "MALE", guardianName: "Anika Acceptance", guardianRelationship: "MOTHER", guardianEmail: applicantEmail, guardianPhone: "+919876543210", address: { city: "Bengaluru", state: "Karnataka" } });
  if (applicationResponse.status !== 201) console.log("Public application response:", applicationResponse.status, applicationResponse.body.error, applicationResponse.body.details);
  const trackingToken = applicationResponse.body.data?.trackingToken as string;
  report("public applicant can create a private-tracked draft application", applicationResponse.status === 201 && trackingToken?.length >= 30 && applicationResponse.body.data.status === "DRAFT");
  const blockedSubmit = await request(app).post(`${publicPath}/status/${trackingToken}/submit`).send({});
  report("application submission is blocked until required email verification and documents are complete", blockedSubmit.status === 409 && blockedSubmit.body.code === "ADMISSIONS_EMAIL_VERIFICATION_REQUIRED");
  const verificationRequest = await request(app).post(`${publicPath}/status/${trackingToken}/contact-verification/request`).send({ channel: "EMAIL" });
  const contactChallenge = verificationRequest.body.data?.challengeId as string;
  const contactVerification = await request(app).post(`${publicPath}/status/${trackingToken}/contact-verification/verify`).send({ challengeId: contactChallenge, channel: "EMAIL", code: deliveredCode });
  report("guardian email verification uses a delivered one-time code and persists verification", verificationRequest.status === 202 && contactVerification.status === 200 && contactVerification.body.data?.verified === true);

  const docBytes = Buffer.from("%PDF-1.4\nPhase 3 synthetic birth certificate\n%%EOF\n", "ascii");
  const uploadResponse = await request(app).post(`${publicPath}/status/${trackingToken}/documents/upload`).send({ documentType: "BIRTH_CERTIFICATE", displayName: "Birth certificate.pdf", mimeType: "application/pdf", sizeBytes: docBytes.length });
  const applicationId = await withTenantContext(prisma, { organizationId: organization.id, schoolId: school.id, userId: ownerId }, tx => tx.admissionApplication.findFirst({ where: { organizationId: organization.id, schoolId: school.id, applicationNumber: applicationResponse.body.data.applicationNumber }, select: { id: true } }).then(row => row?.id || ""));
  const document = uploadResponse.body.data?.document as { id: string; securityStatus: string };
  const upload = uploadResponse.body.data?.upload as { url: string; fields: Record<string, string> };
  const form = new FormData();
  for (const [key, value] of Object.entries(upload?.fields || {})) form.append(key, value);
  form.append("file", new Blob([docBytes], { type: "application/pdf" }), "birth-certificate.pdf");
  const uploadedObject = upload?.url ? await originalFetch(upload.url, { method: "POST", body: form }) : null;
  const completion = await request(app).post(`${publicPath}/status/${trackingToken}/documents/${document?.id}/complete`).send({});
  report("required applicant document receives a private upload and is held for malware scanning", uploadResponse.status === 201 && uploadedObject?.ok === true && completion.body.data?.securityStatus === "QUARANTINED");

  const documentRow = await withTenantContext(prisma, { organizationId: organization.id, schoolId: school.id, userId: ownerId }, tx => tx.admissionApplicationDocument.findFirst({ where: { id: document.id, organizationId: organization.id, schoolId: school.id } }));
  const checklistBeforeScan = await request(app).get(`${admissionPath}/applications/${applicationId}/checklist`).set("Authorization", `Bearer ${ownerToken}`);
  report("school reviewer checklist shows the uploaded required document is still scanning", checklistBeforeScan.status === 200 && checklistBeforeScan.body.data?.requirements?.some((item: { code: string; state: string }) => item.code === "BIRTH_CERTIFICATE" && item.state === "SCANNING"));
  const scanPayload = { kind: "admission", verdict: "CLEAN", objectKey: documentRow?.objectKey, detectedMimeType: "application/pdf", scanReference: `scanner-${randomUUID()}` };
  const scanBody = JSON.stringify(scanPayload);
  const scanTimestamp = String(Math.floor(Date.now() / 1000));
  const scanSignature = createHmac("sha256", process.env.DOCUMENT_SCAN_WEBHOOK_SECRET!).update(scanTimestamp).update(".").update(scanBody).digest("hex");
  const scanResult = await request(app).post(`${api}/internal/documents/${document.id}/scan-result`).set("Content-Type", "application/json").set("x-document-scan-timestamp", scanTimestamp).set("x-document-scan-signature", scanSignature).send(scanBody);
  const review = await request(app).post(`${admissionPath}/applications/${applicationId}/documents/${document.id}/review`).set("Authorization", `Bearer ${ownerToken}`).send({ status: "VERIFIED", reviewNotes: "Original checked against applicant details" });
  if (scanResult.status !== 200 || review.status !== 200) console.log("Document scan/review responses:", scanResult.status, scanResult.body.error, review.status, review.body.error);
  report("signed scanner callback promotes the clean object and reviewer verifies the document", scanResult.status === 200 && review.status === 200 && review.body.data?.securityStatus === "CLEAN");

  const submit = await request(app).post(`${publicPath}/status/${trackingToken}/submit`).send({});
  const applicantAccountChallengeResponse = await request(app).post(`${publicPath}/applicant-account/request-code`).send({ email: applicantEmail });
  const applicantAccountChallenge = applicantAccountChallengeResponse.body.data?.challengeId as string;
  const applicantAccountVerification = await request(app).post(`${publicPath}/applicant-account/verify-code`).send({ challengeId: applicantAccountChallenge, code: deliveredCode });
  const applicantAccountToken = applicantAccountVerification.body.data?.accessToken as string;
  const applicantApplications = await request(app).get(`${publicPath}/applicant-account/applications`).set("Authorization", `Bearer ${applicantAccountToken}`);
  report("verified applicant can submit and link an email account to their application", submit.status === 200 && applicantAccountVerification.status === 200 && applicantApplications.body.data?.applications?.some((item: { applicationNumber: string }) => item.applicationNumber === applicationResponse.body.data.applicationNumber));

  const moveToReview = await request(app).post(`${admissionPath}/applications/${applicationId}/transition`).set("Authorization", `Bearer ${ownerToken}`).send({ toStatus: "UNDER_REVIEW", note: "Reviewer assigned" });
  const decision = await request(app).post(`${admissionPath}/applications/${applicationId}/review-notes`).set("Authorization", `Bearer ${ownerToken}`).send({ noteType: "DECISION", noteText: "Eligibility and required document verified", recommendation: "APPROVE" });
  const approve = await request(app).post(`${admissionPath}/applications/${applicationId}/transition`).set("Authorization", `Bearer ${ownerToken}`).send({ toStatus: "APPROVED", note: "Approved after review" });
  report("authorized school reviewer records a structured decision and approves the application", moveToReview.status === 200 && decision.status === 201 && approve.status === 200);

  const offer = await request(app).post(`${admissionPath}/applications/${applicationId}/offers`).set("Authorization", `Bearer ${ownerToken}`).send({ offerNumber: `P3-OFFER-${randomUUID().slice(0, 8)}`, sectionName: "A", feeAmount: 5000, currencyCode: "INR", expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString() });
  const offerId = offer.body.data?.id as string;
  const publicOffers = await request(app).get(`${publicPath}/status/${trackingToken}/offers`);
  const acceptedOffer = await request(app).post(`${publicPath}/status/${trackingToken}/offers/${offerId}/respond`).send({ decision: "ACCEPTED" });
  const duplicateOfferAcceptance = await request(app).post(`${publicPath}/status/${trackingToken}/offers/${offerId}/respond`).send({ decision: "ACCEPTED" });
  const feeHandoff = await request(app).post(`${admissionPath}/offers/${offerId}/fee-handoff`).set("Authorization", `Bearer ${ownerToken}`).send({});
  report("capacity-safe offer reserves the last seat, applicant acceptance is single-use, and fee handoff is created", offer.status === 201 && publicOffers.status === 200 && acceptedOffer.status === 200 && duplicateOfferAcceptance.status === 409 && feeHandoff.status === 201);

  await prisma.user.create({ data: { id: deniedUserId, email: `p3-denied-${randomUUID()}@example.invalid`, displayName: "Unauthorized Phase 3 User", passwordHash: "unused-acceptance-password-hash" } });
  await prisma.userSession.create({ data: { id: deniedSessionId, userId: deniedUserId, refreshTokenHash: randomUUID(), expiresAt: new Date(Date.now() + 60 * 60 * 1000) } });
  const deniedToken = await issueAccessToken({ sub: deniedUserId, sessionId: deniedSessionId });
  const deniedApplicationRead = await request(app).get(`${admissionPath}/applications`).set("Authorization", `Bearer ${deniedToken}`);
  report("admissions application data is denied to a user without school membership", deniedApplicationRead.status === 403);

  const conversion = await request(app).post(`${admissionPath}/applications/${applicationId}/convert`).set("Authorization", `Bearer ${ownerToken}`).send({ enrolledOn: "2026-11-29", sectionName: "A" });
  const conversionRetry = await request(app).post(`${admissionPath}/applications/${applicationId}/convert`).set("Authorization", `Bearer ${ownerToken}`).send({ enrolledOn: "2026-11-29", sectionName: "A" });
  const studentId = conversion.body.data?.studentId as string;
  const enrollmentAndFamily = await withTenantContext(prisma, { organizationId: organization.id, schoolId: school.id, userId: ownerId }, async tx => {
    const [student, enrollments, links, handoff, history, capacityAfter] = await Promise.all([
      tx.student.findFirst({ where: { id: studentId, organizationId: organization.id, schoolId: school.id } }),
      tx.studentEnrollment.findMany({ where: { studentId, organizationId: organization.id, schoolId: school.id } }),
      tx.studentGuardian.findMany({ where: { studentId, organizationId: organization.id, schoolId: school.id }, include: { guardian: true } }),
      tx.admissionFeeHandoff.findFirst({ where: { organizationId: organization.id, schoolId: school.id, applicationId } }),
      tx.admissionStageHistory.findMany({ where: { organizationId: organization.id, schoolId: school.id, applicationId }, orderBy: { createdAt: "asc" } }),
      tx.gradeSectionCapacity.findFirst({ where: { organizationId: organization.id, schoolId: school.id, academicYearId: yearId, gradeLevelId: gradeId, sectionName: "A" } })
    ]);
    return { student, enrollments, links, handoff, history, capacityAfter };
  });
  const staffNotifications = await request(app).get(`${admissionPath}/notifications`).set("Authorization", `Bearer ${ownerToken}`);
  report("accepted offer converts once into a student, guardian link, enrollment, and fee ledger handoff", conversion.status === 201 && conversionRetry.status === 200 && conversionRetry.body.data?.idempotent === true && enrollmentAndFamily.student !== null && enrollmentAndFamily.enrollments.length === 1 && enrollmentAndFamily.links.length === 1 && enrollmentAndFamily.links[0]?.guardian.email === applicantEmail && enrollmentAndFamily.handoff?.status === "LEDGER_CREATED" && enrollmentAndFamily.capacityAfter?.reservedSeats === 0 && enrollmentAndFamily.capacityAfter?.enrolledSeats === 1);
  report("verified applicant email is retained as verified guardian contact", Boolean(enrollmentAndFamily.links[0]?.guardian.emailVerifiedAt));
  const guardianId = enrollmentAndFamily.links[0]?.guardianId as string;
  const parentInvitation = await request(app).post(`${api}/${organization.id}/${school.id}/parents/guardians/${guardianId}/invitations`).set("Authorization", `Bearer ${ownerToken}`).send({ consentVersion: "P592-1", consentNoticeText: "I agree that the school may use this verified guardian account to provide education, safety and school-service information for the linked child." });
  const invitationRow = await withTenantContext(prisma, { organizationId: organization.id, schoolId: school.id, userId: ownerId }, tx => tx.parentInvitation.findFirst({ where: { organizationId: organization.id, schoolId: school.id, guardianId }, orderBy: { createdAt: "desc" } }));
  const invitationPayload = invitationRow?.deliveryCiphertext ? decryptInvitationPayload({ deliveryCiphertext: invitationRow.deliveryCiphertext, deliveryNonce: invitationRow.deliveryNonce, deliveryTag: invitationRow.deliveryTag }) : null;
  const acceptedParentInvitation = invitationPayload ? await request(app).post(`${api}/invitations/accept`).send({ token: invitationPayload.token, password: "Phase3-Parent-Password-2026!", consentAccepted: true, consentVersion: "P592-1" }) : null;
  parentUserId = (acceptedParentInvitation?.body.data?.userId as string | undefined) || "";
  const parentMembership = parentUserId ? await hasSchoolPermission(parentUserId, organization.id, school.id, "parent.portal.read") : false;
  if (parentInvitation.status !== 202 || acceptedParentInvitation?.status !== 201 || !parentMembership) console.log("Parent portal invitation response:", parentInvitation.status, parentInvitation.body.error, acceptedParentInvitation?.status, acceptedParentInvitation?.body.error, Boolean(invitationPayload));
  report("guardian accepts the privacy-notice invitation and receives least-privilege parent account access", parentInvitation.status === 202 && acceptedParentInvitation?.status === 201 && acceptedParentInvitation.body.data?.guardianId === guardianId && parentMembership);
  report("review history and role-scoped notifications are persisted for the completed journey", enrollmentAndFamily.history.some(entry => entry.toStatus === "SUBMITTED") && enrollmentAndFamily.history.some(entry => entry.toStatus === "CONVERTED") && staffNotifications.status === 200 && staffNotifications.body.unreadCount > 0);
  const applicantStatus = await request(app).get(`${publicPath}/status/${trackingToken}`);
  const refreshedApplicantApplications = await request(app).get(`${publicPath}/applicant-account/applications`).set("Authorization", `Bearer ${applicantAccountToken}`);
  report("completed application status remains visible to the applicant account and tracking-token owner", refreshedApplicantApplications.body.data?.applications?.some((item: { status: string }) => item.status === "CONVERTED") && applicantStatus.status === 200 && applicantStatus.body.data?.status === "CONVERTED");
  if (process.env.RUN_PHASE5_ACCEPTANCE === "true") {
    const phase5StudentUserId = `p5-student-${randomUUID()}`;
    const phase5StudentSessionId = `p5-student-session-${randomUUID()}`;
    const phase5ReviewerId = `p5-reviewer-${randomUUID()}`;
    const phase5ReviewerSessionId = `p5-reviewer-session-${randomUUID()}`;
    const phase5ParentSessionId = `p5-parent-session-${randomUUID()}`;
    phase5UserIds.push(phase5StudentUserId, phase5ReviewerId);
    phase5SessionIds.push(phase5StudentSessionId, phase5ReviewerSessionId, phase5ParentSessionId);
    await prisma.user.createMany({ data: [
      { id: phase5StudentUserId, email: `p5-student-${randomUUID()}@example.invalid`, displayName: "Phase 5 Student", passwordHash: "unused-acceptance-password-hash", emailVerifiedAt: new Date() },
      { id: phase5ReviewerId, email: `p5-reviewer-${randomUUID()}@example.invalid`, displayName: "Phase 5 Reviewer", passwordHash: "unused-acceptance-password-hash", emailVerifiedAt: new Date() }
    ] });
    await prisma.userSession.createMany({ data: [
      { id: phase5StudentSessionId, userId: phase5StudentUserId, refreshTokenHash: randomUUID(), expiresAt: new Date(Date.now() + 60 * 60 * 1000) },
      { id: phase5ReviewerSessionId, userId: phase5ReviewerId, refreshTokenHash: randomUUID(), expiresAt: new Date(Date.now() + 60 * 60 * 1000) },
      { id: phase5ParentSessionId, userId: parentUserId, refreshTokenHash: randomUUID(), expiresAt: new Date(Date.now() + 60 * 60 * 1000) }
    ] });
    const phase5ReviewerRoles = await withTenantContext(prisma, { organizationId: organization.id, schoolId: school.id, userId: ownerId }, async tx => tx.userRoleAssignment.findMany({ where: { userId: ownerId, organizationId: organization.id, schoolId: school.id }, select: { roleId: true, scopeType: true, organizationId: true, schoolId: true } }));
    await withTenantContext(prisma, { organizationId: organization.id, schoolId: school.id, userId: ownerId }, async tx => {
      await tx.organizationMembership.create({ data: { userId: phase5ReviewerId, organizationId: organization.id, status: "ACTIVE", joinedAt: new Date() } });
      await tx.schoolMembership.create({ data: { userId: phase5ReviewerId, organizationId: organization.id, schoolId: school.id, status: "ACTIVE", joinedAt: new Date() } });
      await tx.userRoleAssignment.createMany({ data: phase5ReviewerRoles.map(role => ({ ...role, userId: phase5ReviewerId, assignedBy: ownerId })) });
    });
    const phase5Setup = await withTenantContext(prisma, { organizationId: organization.id, schoolId: school.id, userId: ownerId }, async tx => {
      await tx.schoolBoardProfile.upsert({ where: { schoolId: school.id }, create: { organizationId: organization.id, schoolId: school.id, boardKey: "CUSTOM", boardName: "Phase 5 Test Board", createdBy: ownerId }, update: { boardKey: "CUSTOM", boardName: "Phase 5 Test Board" } });
      const version = await tx.curriculumVersion.create({ data: { organizationId: organization.id, schoolId: school.id, academicYearId: yearId, name: "Phase 5 Curriculum", code: `P5-${randomUUID().slice(0, 8)}`, boardKey: "CUSTOM", status: "ACTIVE", createdBy: ownerId } });
      const subject = await tx.curriculumSubject.create({ data: { organizationId: organization.id, schoolId: school.id, curriculumVersionId: version.id, gradeLevelId: gradeId, code: `MATH-${randomUUID().slice(0, 6)}`, name: "Mathematics", isMandatory: true } });
      const staff = await tx.staffMember.create({ data: { organizationId: organization.id, schoolId: school.id, employeeNumber: `P5-${randomUUID().slice(0, 8)}`, firstName: "Assessment", lastName: "Teacher", status: "ACTIVE", userId: ownerId, createdBy: ownerId } });
      const assignment = await tx.teacherAssignment.create({ data: { organizationId: organization.id, schoolId: school.id, staffMemberId: staff.id, academicYearId: yearId, gradeLevelId: gradeId, sectionName: "A", curriculumSubjectId: subject.id, isClassTeacher: false, createdBy: ownerId } });
      const weekday = ((new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`).getUTCDay() + 6) % 7) + 1;
      await tx.teacherTimetableSlot.create({ data: { organizationId: organization.id, schoolId: school.id, teacherAssignmentId: assignment.id, academicYearId: yearId, dayOfWeek: weekday, periodNumber: 1, startsAt: "09:00", endsAt: "09:45", subjectName: subject.name, createdBy: ownerId } });
      await tx.studentAccountLink.create({ data: { organizationId: organization.id, schoolId: school.id, studentId, userId: phase5StudentUserId, linkedBy: ownerId } });
      return { version, subject, assignment, weekday };
    });
    const phase5LinkProbe = await withTenantContext(prisma, { organizationId: organization.id, schoolId: school.id, userId: ownerId }, tx => tx.studentAccountLink.findFirst({ where: { organizationId: organization.id, schoolId: school.id, studentId, userId: phase5StudentUserId, isActive: true } }));
    if (!phase5LinkProbe) console.log("Phase 5 student-link probe: missing", phase5StudentUserId, studentId);
    const phase5StudentToken = await issueAccessToken({ sub: phase5StudentUserId, sessionId: phase5StudentSessionId });
    const phase5ReviewerToken = await issueAccessToken({ sub: phase5ReviewerId, sessionId: phase5ReviewerSessionId });
    const phase5ParentToken = await issueAccessToken({ sub: parentUserId, sessionId: phase5ParentSessionId });
    const phase5Date = new Date().toISOString().slice(0, 10);
    const phase5StudentPath = `${api}/students/me/${organization.id}/${school.id}`;
    const phase5Timetable = await request(app).get(`${phase5StudentPath}/timetable?date=${phase5Date}`).set("Authorization", `Bearer ${phase5StudentToken}`);
    if (phase5Timetable.status !== 200 || !phase5Timetable.body.data?.some((slot: { subjectName: string; dayOfWeek: number }) => slot.subjectName === phase5Setup.subject.name && slot.dayOfWeek === phase5Setup.weekday)) console.log("Phase 5 timetable response:", phase5Timetable.status, phase5Timetable.body.error, phase5Timetable.body.data);
    report("student timetable resolves the assigned curriculum subject on the correct weekday", phase5Timetable.status === 200 && phase5Timetable.body.data?.some((slot: { subjectName: string; dayOfWeek: number }) => slot.subjectName === phase5Setup.subject.name && slot.dayOfWeek === phase5Setup.weekday));

    const phase5Attendance = await request(app).post(`${api}/${organization.id}/${school.id}/attendance/sessions`).set("Authorization", `Bearer ${ownerToken}`).send({ academicYearId: yearId, gradeLevelId: gradeId, sectionName: "A", sessionDate: phase5Date });
    const phase5AttendanceId = phase5Attendance.body.data?.id as string;
    const phase5AttendanceOpened = await request(app).post(`${api}/${organization.id}/${school.id}/attendance/sessions/${phase5AttendanceId}/open`).set("Authorization", `Bearer ${ownerToken}`).send({});
    const phase5AttendanceReplayKey = `p5-replay-${randomUUID()}`;
    const phase5AttendanceMarks = await request(app).post(`${api}/${organization.id}/${school.id}/attendance/sessions/${phase5AttendanceId}/marks`).set("Authorization", `Bearer ${ownerToken}`).set("Idempotency-Key", phase5AttendanceReplayKey).send({ marks: [{ studentId, status: "PRESENT" }] });
    const phase5AttendanceReplay = await request(app).post(`${api}/${organization.id}/${school.id}/attendance/sessions/${phase5AttendanceId}/marks`).set("Authorization", `Bearer ${ownerToken}`).set("Idempotency-Key", phase5AttendanceReplayKey).send({ marks: [{ studentId, status: "PRESENT" }] });
    const phase5AttendanceConflict = await request(app).post(`${api}/${organization.id}/${school.id}/attendance/sessions/${phase5AttendanceId}/marks`).set("Authorization", `Bearer ${ownerToken}`).set("Idempotency-Key", phase5AttendanceReplayKey).send({ marks: [{ studentId, status: "ABSENT" }] });
    const phase5AttendanceSubmitted = await request(app).post(`${api}/${organization.id}/${school.id}/attendance/sessions/${phase5AttendanceId}/submit`).set("Authorization", `Bearer ${ownerToken}`).send({});
    const phase5StudentAttendance = await request(app).get(`${phase5StudentPath}/attendance?from=${phase5Date}&to=${phase5Date}`).set("Authorization", `Bearer ${phase5StudentToken}`);
    report("attendance is idempotent, conflicts on a changed replay, and appears for the same student/date", phase5Attendance.status === 201 && phase5AttendanceOpened.status === 200 && phase5AttendanceMarks.status === 201 && phase5AttendanceReplay.status === 200 && phase5AttendanceConflict.status === 409 && phase5AttendanceSubmitted.status === 200 && phase5StudentAttendance.status === 200 && phase5StudentAttendance.body.data?.some((item: { status: string }) => item.status === "PRESENT"));

    const phase5LessonPlan = await request(app).post(`${api}/curriculum/${organization.id}/${school.id}/versions/${phase5Setup.version.id}/lesson-plans`).set("Authorization", `Bearer ${ownerToken}`).send({ title: "Fractions and equivalent values", gradeLevelId: gradeId, curriculumSubjectId: phase5Setup.subject.id, plannedDate: phase5Date, durationMinutes: 45, status: "PLANNED", objectives: "Represent equivalent fractions" });
    const phase5Lessons = await request(app).get(`${api}/curriculum/${organization.id}/${school.id}/versions/${phase5Setup.version.id}/lesson-plans?gradeLevelId=${gradeId}`).set("Authorization", `Bearer ${ownerToken}`);
    report("lesson planning persists the same grade and curriculum subject used by timetable and exams", phase5LessonPlan.status === 201 && phase5Lessons.status === 200 && phase5Lessons.body.data?.some((plan: { id: string; curriculumSubjectId: string }) => plan.id === phase5LessonPlan.body.data?.id && plan.curriculumSubjectId === phase5Setup.subject.id));

    const phase5DueAt = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
    const phase5Homework = await request(app).post(`${api}/${organization.id}/${school.id}/parents/children/${studentId}/homework`).set("Authorization", `Bearer ${phase5ReviewerToken}`).send({ title: "Fractions practice", subjectName: phase5Setup.subject.name, curriculumSubjectId: phase5Setup.subject.id, description: "Submit two equivalent fraction examples.", dueAt: phase5DueAt, publish: false });
    const homeworkId = phase5Homework.body.data?.id as string;
    const phase5HomeworkRequest = await request(app).post(`${api}/${organization.id}/${school.id}/parents/homework/${homeworkId}/request-approval`).set("Authorization", `Bearer ${phase5ReviewerToken}`).send({});
    const phase5SelfApproval = await request(app).post(`${api}/${organization.id}/${school.id}/parents/homework/${homeworkId}/approve`).set("Authorization", `Bearer ${phase5ReviewerToken}`).send({ decision: "APPROVE" });
    const phase5HomeworkApproval = await request(app).post(`${api}/${organization.id}/${school.id}/parents/homework/${homeworkId}/approve`).set("Authorization", `Bearer ${ownerToken}`).send({ decision: "APPROVE" });
    const phase5HomeworkPublish = await request(app).patch(`${api}/${organization.id}/${school.id}/parents/homework/${homeworkId}/publish`).set("Authorization", `Bearer ${phase5ReviewerToken}`).send({});
    const phase5StudentHomework = await request(app).get(`${phase5StudentPath}/homework`).set("Authorization", `Bearer ${phase5StudentToken}`);
    const phase5Submission = await request(app).post(`${phase5StudentPath}/homework/${homeworkId}/submission`).set("Authorization", `Bearer ${phase5StudentToken}`).send({ answerText: "1/2 equals 2/4." });
    const submissionId = phase5Submission.body.data?.id as string;
    const phase5Grade = await request(app).patch(`${api}/${organization.id}/${school.id}/parents/homework/submissions/${submissionId}/grade`).set("Authorization", `Bearer ${ownerToken}`).send({ score: 9, maxScore: 10, teacherFeedback: "Correct equivalent fractions." });
    if (phase5Homework.status !== 201 || phase5HomeworkRequest.status !== 202 || phase5SelfApproval.status !== 403 || phase5HomeworkApproval.status !== 200 || phase5HomeworkPublish.status !== 200 || phase5StudentHomework.status !== 200 || !phase5StudentHomework.body.data?.some((item: { id: string; curriculumSubjectId: string }) => item.id === homeworkId && item.curriculumSubjectId === phase5Setup.subject.id) || phase5Submission.status !== 201 || phase5Grade.status !== 200) console.log("Phase 5 homework responses:", phase5Homework.status, phase5Homework.body, phase5HomeworkRequest.status, phase5SelfApproval.status, phase5HomeworkApproval.status, phase5HomeworkPublish.status, phase5StudentHomework.status, phase5StudentHomework.body, phase5Submission.status, phase5Submission.body, phase5Grade.status, phase5Grade.body);
    report("subject-linked homework requires independent approval, reaches the student, and is submitted and graded", phase5Homework.status === 201 && phase5HomeworkRequest.status === 202 && phase5SelfApproval.status === 403 && phase5HomeworkApproval.status === 200 && phase5HomeworkPublish.status === 200 && phase5StudentHomework.status === 200 && phase5StudentHomework.body.data?.some((item: { id: string; curriculumSubjectId: string }) => item.id === homeworkId && item.curriculumSubjectId === phase5Setup.subject.id) && phase5Submission.status === 201 && phase5Grade.status === 200);

    const phase5Exam = await request(app).post(`${api}/${organization.id}/${school.id}/exams`).set("Authorization", `Bearer ${ownerToken}`).send({ academicYearId: yearId, gradeLevelId: gradeId, sectionName: "A", curriculumSubjectId: phase5Setup.subject.id, subjectName: phase5Setup.subject.name, examName: "Fractions assessment", examDate: phase5Date, maxMarks: 100, passMarks: 40 });
    const examId = phase5Exam.body.data?.id as string;
    const phase5ExamRoster = await request(app).get(`${api}/${organization.id}/${school.id}/exams/${examId}/roster`).set("Authorization", `Bearer ${ownerToken}`);
    const phase5Marks = await request(app).put(`${api}/${organization.id}/${school.id}/exams/${examId}/marks`).set("Authorization", `Bearer ${ownerToken}`).send({ marks: [{ studentId, status: "PRESENT", score: 92 }] });
    const phase5PublishedExam = await request(app).post(`${api}/${organization.id}/${school.id}/exams/${examId}/publish`).set("Authorization", `Bearer ${ownerToken}`).send({});
    const phase5StudentExams = await request(app).get(`${phase5StudentPath}/exams`).set("Authorization", `Bearer ${phase5StudentToken}`);
    report("teacher assessment is subject-assignment scoped and the published result appears to the linked student", phase5Exam.status === 201 && phase5ExamRoster.status === 200 && phase5ExamRoster.body.data?.some((row: { studentId: string }) => row.studentId === studentId) && phase5Marks.status === 200 && phase5PublishedExam.status === 200 && phase5StudentExams.status === 200 && phase5StudentExams.body.data?.some((row: { id: string; score: number }) => row.id === examId && row.score === 92));

    const phase5Schema = await request(app).post(`${api}/${organization.id}/${school.id}/report-card-schemas`).set("Authorization", `Bearer ${ownerToken}`).send({ academicYearId: yearId, gradeLevelId: gradeId, boardKey: "CUSTOM", code: `P5-${randomUUID().slice(0, 8)}`, version: 1, subjects: [{ code: "MAT", name: "Mathematics", components: [{ key: "TERM", label: "Term assessment", maxMarks: 100, passMarks: 40 }] }], gradingPolicy: { gradeBands: [{ minimumPercent: 90, grade: "A", gradePoint: 10 }, { minimumPercent: 0, grade: "F", gradePoint: 0 }], passPercent: 40, rankPolicy: "COMPETITION", absencePolicy: "ZERO" } });
    const schemaId = phase5Schema.body.data?.id as string;
    const phase5SchemaActivated = await request(app).post(`${api}/${organization.id}/${school.id}/report-card-schemas/${schemaId}/activate`).set("Authorization", `Bearer ${ownerToken}`).send({});
    const phase5EligibleExams = await request(app).get(`${api}/${organization.id}/${school.id}/report-card-schemas/${schemaId}/eligible-exams`).set("Authorization", `Bearer ${ownerToken}`);
    const phase5Aggregation = await request(app).post(`${api}/${organization.id}/${school.id}/report-cards/aggregate`).set("Authorization", `Bearer ${ownerToken}`).send({ schemaVersionId: schemaId, termLabel: "Term 1", sectionName: "A", mappings: [{ examId, subjectCode: "MAT", componentKey: "TERM" }] });
    const reportCardId = phase5Aggregation.body.data?.reportCards?.[0]?.id as string;
    const phase5ReportRequest = await request(app).post(`${api}/${organization.id}/${school.id}/report-cards/${reportCardId}/request-approval`).set("Authorization", `Bearer ${ownerToken}`).send({});
    const phase5ReportApproval = await request(app).post(`${api}/${organization.id}/${school.id}/report-cards/${reportCardId}/approve`).set("Authorization", `Bearer ${phase5ReviewerToken}`).send({ decision: "APPROVE" });
    const phase5ReportPublish = await request(app).post(`${api}/${organization.id}/${school.id}/report-cards/${reportCardId}/publish-versioned`).set("Authorization", `Bearer ${ownerToken}`).send({});
    const phase5StudentReports = await request(app).get(`${phase5StudentPath}/report-cards`).set("Authorization", `Bearer ${phase5StudentToken}`);
    const phase5ParentReports = await request(app).get(`${api}/parents/${organization.id}/${school.id}/portal/children/${studentId}/report-cards`).set("Authorization", `Bearer ${phase5ParentToken}`);
    report("published exam aggregation applies schema policy, requires independent approval, creates a private PDF and reaches student and parent", phase5Schema.status === 201 && phase5SchemaActivated.status === 200 && phase5EligibleExams.status === 200 && phase5EligibleExams.body.data?.some((row: { id: string }) => row.id === examId) && phase5Aggregation.status === 201 && phase5Aggregation.body.data?.count === 1 && phase5ReportRequest.status === 202 && phase5ReportApproval.status === 200 && phase5ReportPublish.status === 200 && phase5ReportPublish.body.data?.artifact?.sizeBytes && phase5StudentReports.status === 200 && phase5StudentReports.body.data?.some((row: { id: string }) => row.id === reportCardId) && phase5ParentReports.status === 200 && phase5ParentReports.body.data?.some((row: { id: string }) => row.id === reportCardId));

    const phase5Snapshot = await withTenantContext(prisma, { organizationId: organization.id, schoolId: school.id, userId: ownerId }, async tx => ({ notifications: await tx.parentNotification.count({ where: { organizationId: organization.id, schoolId: school.id, studentId, category: "REPORT_CARD" } }), audit: await tx.reportCardApprovalEvent.findMany({ where: { organizationId: organization.id, schoolId: school.id, reportCardId }, select: { action: true } }) }));
    report("report publication records the consent-aware parent inbox notification and independent approval audit", phase5Snapshot.notifications > 0 && phase5Snapshot.audit.some(event => event.action === "APPROVE") && phase5Snapshot.audit.some(event => event.action === "PUBLISHED"));
    console.log("P594 Phase 5 restricted-role academic delivery acceptance: PASS");

    if (process.env.RUN_PHASE6_ACCEPTANCE === "true") {
      const financeBase = `${api}/${organization.id}/${school.id}/parents`;
      const phase6Charge = await request(app).post(`${financeBase}/children/${studentId}/fees`).set("Authorization", `Bearer ${phase5ReviewerToken}`).send({ chargeCode: `P595-${randomUUID().slice(0, 8)}`, title: "Phase 6 term fee", category: "TUITION", currency: "INR", amount: 1234.56, dueAt: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10) });
      const phase6ChargeId = phase6Charge.body.data?.id as string;
      const phase6Submit = await request(app).post(`${financeBase}/fees/${phase6ChargeId}/submit-approval`).set("Authorization", `Bearer ${phase5ReviewerToken}`).send({});
      const phase6Approval = await request(app).post(`${financeBase}/fees/${phase6ChargeId}/approval-decision`).set("Authorization", `Bearer ${ownerToken}`).send({ decision: "APPROVE" });
      const phase6Publish = await request(app).patch(`${financeBase}/fees/${phase6ChargeId}/publish`).set("Authorization", `Bearer ${ownerToken}`).send({});
      const phase6InvoiceDraft = await request(app).post(`${financeBase}/fees/charges/${phase6ChargeId}/invoice`).set("Authorization", `Bearer ${ownerToken}`).send({});
      const phase6InvoiceId = phase6InvoiceDraft.body.data?.id as string;
      const phase6InvoiceIssue = await request(app).patch(`${financeBase}/fees/invoices/${phase6InvoiceId}/issue`).set("Authorization", `Bearer ${ownerToken}`).send({});
      if (phase6Charge.status !== 201 || phase6Submit.status !== 200 || phase6Approval.status !== 200 || phase6Publish.status !== 200 || phase6InvoiceDraft.status !== 201 || phase6InvoiceIssue.status !== 200) console.log("Phase 6 charge/invoice responses:", ...[phase6Charge, phase6Submit, phase6Approval, phase6Publish, phase6InvoiceDraft, phase6InvoiceIssue].map(response => ({ status: response.status, body: response.body })));
      report("finance approval publishes a fee, posts its charge journal and issues the student invoice", phase6Charge.status === 201 && phase6Submit.status === 200 && phase6Approval.status === 200 && phase6Publish.status === 200 && phase6InvoiceDraft.status === 201 && phase6InvoiceIssue.status === 200);

      const checkoutPath = `${api}/parents/${organization.id}/${school.id}/portal/children/${studentId}/fees/${phase6ChargeId}/checkout`;
      const checkoutKey = `p595-checkout-${randomUUID()}`;
      const phase6Checkout = await request(app).post(checkoutPath).set("Authorization", `Bearer ${phase5ParentToken}`).set("Idempotency-Key", checkoutKey).send({});
      const phase6CheckoutReplay = await request(app).post(checkoutPath).set("Authorization", `Bearer ${phase5ParentToken}`).set("Idempotency-Key", checkoutKey).send({});
      const checkoutId = phase6Checkout.body.data?.id as string;
      const linkUrl = new URL(String(phase6Checkout.body.data?.url || "https://invalid.example"));
      const checkoutRow = await withTenantContext(prisma, { organizationId: organization.id, schoolId: school.id, userId: ownerId }, tx => tx.schoolFeeGatewayCheckout.findFirst({ where: { id: checkoutId, organizationId: organization.id, schoolId: school.id } }));
      report("parent receives a hosted Razorpay link for the invoice balance and a retry reuses the same idempotent checkout", phase6Checkout.status === 201 && phase6CheckoutReplay.status === 200 && phase6CheckoutReplay.body.data?.id === checkoutId && checkoutRow?.providerPaymentLinkId === fakeRazorpayPaymentLinkId && linkUrl.hostname === "rzp.io");

      const paymentId = `pay_${randomUUID().replaceAll("-", "")}`;
      const paidAt = Math.floor(Date.now() / 1000);
      const eventBody = Buffer.from(JSON.stringify({ event: "payment_link.paid", payload: { payment_link: { entity: { id: fakeRazorpayPaymentLinkId, status: "paid", amount: 123456, amount_paid: 123456, currency: "INR", payments: [{ id: paymentId, amount: 123456, currency: "INR", created_at: paidAt }] } } } }));
      const webhookSignature = createHmac("sha256", "phase6-razorpay-webhook-test-secret").update(eventBody).digest("hex");
      const webhookPath = `${api}/webhooks/razorpay-school-fees/`;
      const forgedWebhook = await request(app).post(webhookPath).set("X-Razorpay-Event-Id", `evt_${randomUUID()}`).set("X-Razorpay-Signature", "0".repeat(64)).set("Content-Type", "application/json").send(eventBody.toString("utf8"));
      const eventId = `evt_${randomUUID().replaceAll("-", "")}`;
      const phase6Webhook = await request(app).post(webhookPath).set("X-Razorpay-Event-Id", eventId).set("X-Razorpay-Signature", webhookSignature).set("Content-Type", "application/json").send(eventBody.toString("utf8"));
      const phase6WebhookReplay = await request(app).post(webhookPath).set("X-Razorpay-Event-Id", eventId).set("X-Razorpay-Signature", webhookSignature).set("Content-Type", "application/json").send(eventBody.toString("utf8"));
      const phase6ParentFees = await request(app).get(`${api}/parents/${organization.id}/${school.id}/portal/children/${studentId}/fees?limit=20`).set("Authorization", `Bearer ${phase5ParentToken}`);
      const phase6StudentFees = await request(app).get(`${api}/students/me/${organization.id}/${school.id}/fees?limit=20`).set("Authorization", `Bearer ${phase5StudentToken}`);
      const phase6PaidFee = phase6ParentFees.body.data?.find((fee: { id: string }) => fee.id === phase6ChargeId);
      const phase6StudentPaidFee = phase6StudentFees.body.data?.find((fee: { id: string }) => fee.id === phase6ChargeId);
      const phase6Ledger = await withTenantContext(prisma, { organizationId: organization.id, schoolId: school.id, userId: ownerId }, async tx => ({ charge: await tx.studentFeeCharge.findFirst({ where: { id: phase6ChargeId }, select: { amountPaid: true, status: true } }), invoice: await tx.schoolFeeInvoice.findFirst({ where: { id: phase6InvoiceId }, select: { amountDue: true, status: true } }), payment: await tx.studentFeePayment.findFirst({ where: { reference: `RAZORPAY:${paymentId}`, organizationId: organization.id, schoolId: school.id }, include: { feeReceipt: true } }), gatewayJournal: await tx.accountingJournalEntry.findFirst({ where: { organizationId: organization.id, schoolId: school.id, sourceType: "FEE_PAYMENT", sourceId: (await tx.studentFeePayment.findFirst({ where: { reference: `RAZORPAY:${paymentId}`, organizationId: organization.id, schoolId: school.id }, select: { id: true } }))?.id }, include: { lines: true } }), event: await tx.schoolFeeGatewayWebhookEvent.findFirst({ where: { providerEventId: eventId }, select: { processingStatus: true, lastErrorCode: true } }) }));
      const journalBalanced = phase6Ledger.gatewayJournal && phase6Ledger.gatewayJournal.lines.reduce((sum, line) => sum + Math.round(Number(line.debit) * 100), 0) === phase6Ledger.gatewayJournal.lines.reduce((sum, line) => sum + Math.round(Number(line.credit) * 100), 0);
      report("signed payment callback is forgery-resistant, idempotent, posts a balanced journal, updates invoice/charge, and issues receipts to Parent and Student", forgedWebhook.status === 401 && phase6Webhook.status === 200 && phase6WebhookReplay.status === 200 && phase6WebhookReplay.body.duplicate === true && Number(phase6Ledger.charge?.amountPaid) === 1234.56 && phase6Ledger.charge?.status === "PAID" && Number(phase6Ledger.invoice?.amountDue) === 0 && phase6Ledger.invoice?.status === "PAID" && phase6Ledger.payment?.feeReceipt?.receiptNumber && phase6PaidFee?.payments?.some((payment: { reference: string; feeReceipt?: { receiptNumber: string } }) => payment.reference === `RAZORPAY:${paymentId}` && Boolean(payment.feeReceipt?.receiptNumber)) && phase6StudentFees.status === 200 && phase6StudentPaidFee?.payments?.some((payment: { reference: string; feeReceipt?: { receiptNumber: string } }) => payment.reference === `RAZORPAY:${paymentId}` && Boolean(payment.feeReceipt?.receiptNumber)) && journalBalanced && phase6Ledger.event?.processingStatus === "PROCESSED");
      console.log("P595 Phase 6 restricted-role Razorpay fee acceptance: PASS");
    }

    if (process.env.RUN_PHASE7_ACCEPTANCE === "true") {
      const hrBase = `${api}/${organization.id}/${school.id}/hr`;
      const payrollBase = `${api}/${organization.id}/${school.id}/payroll`;
      const phase7StaffUserId = `p7-staff-${randomUUID()}`;
      const phase7StaffSessionId = `p7-staff-session-${randomUUID()}`;
      phase7UserIds.push(phase7StaffUserId);
      phase7SessionIds.push(phase7StaffSessionId);
      await prisma.user.create({ data: { id: phase7StaffUserId, email: `p7-staff-${randomUUID()}@example.invalid`, displayName: "Phase 7 Staff", passwordHash: "unused-acceptance-password-hash", emailVerifiedAt: new Date() } });
      await prisma.userSession.create({ data: { id: phase7StaffSessionId, userId: phase7StaffUserId, refreshTokenHash: randomUUID(), expiresAt: new Date(Date.now() + 60 * 60 * 1000) } });
      const phase7StaffToken = await issueAccessToken({ sub: phase7StaffUserId, sessionId: phase7StaffSessionId });
      const phase7Staff = await withTenantContext(prisma, { organizationId: organization.id, schoolId: school.id, userId: ownerId }, async tx => {
        await tx.organizationMembership.create({ data: { userId: phase7StaffUserId, organizationId: organization.id, status: "ACTIVE", joinedAt: new Date() } });
        await tx.schoolMembership.create({ data: { userId: phase7StaffUserId, organizationId: organization.id, schoolId: school.id, status: "ACTIVE", joinedAt: new Date() } });
        await Promise.all(Array.from({ length: 7 }, (_, dayOfWeek) => tx.schoolDayConfiguration.upsert({ where: { schoolId_dayOfWeek: { schoolId: school.id, dayOfWeek } }, create: { organizationId: organization.id, schoolId: school.id, dayOfWeek, isWorkingDay: dayOfWeek >= 1 && dayOfWeek <= 5 }, update: { isWorkingDay: dayOfWeek >= 1 && dayOfWeek <= 5 } })));
        const first = await tx.staffMember.create({ data: { organizationId: organization.id, schoolId: school.id, employeeNumber: `P7-${randomUUID().slice(0, 7)}`, firstName: "Leave", lastName: "Staff", status: "ACTIVE", userId: phase7StaffUserId, dateOfJoining: new Date("2027-03-01T00:00:00Z"), createdBy: ownerId } });
        const second = await tx.staffMember.create({ data: { organizationId: organization.id, schoolId: school.id, employeeNumber: `P7-${randomUUID().slice(0, 7)}`, firstName: "Prorated", lastName: "Staff", status: "ACTIVE", dateOfJoining: new Date("2027-03-08T00:00:00Z"), createdBy: ownerId } });
        return { first, second };
      });
      const structure = await request(app).post(`${payrollBase}/structures`).set("Authorization", `Bearer ${phase5ReviewerToken}`).send({ name: "P7 Monthly Salary", baseSalary: 30000, components: [{ name: "HRA", kind: "earning", calculation: "percent", value: 20 }, { name: "PF", kind: "deduction", calculation: "percent", value: 12 }] });
      const structureId = structure.body.data?.id as string;
      const assignFirst = await request(app).post(`${payrollBase}/assignments`).set("Authorization", `Bearer ${phase5ReviewerToken}`).send({ staffMemberId: phase7Staff.first.id, structureId, effectiveFrom: "2027-03-01T00:00:00.000Z" });
      const assignSecond = await request(app).post(`${payrollBase}/assignments`).set("Authorization", `Bearer ${phase5ReviewerToken}`).send({ staffMemberId: phase7Staff.second.id, structureId, effectiveFrom: "2027-03-01T00:00:00.000Z" });
      report("payroll structures and effective salary assignments are tenant scoped and persisted", structure.status === 201 && assignFirst.status === 201 && assignSecond.status === 201);

      const invalidLeave = await request(app).post(`${api}/staff/me/${organization.id}/${school.id}/hr/leave`).set("Authorization", `Bearer ${phase7StaffToken}`).send({ leaveType: "UNPAID", startDate: "2027-02-30", endDate: "2027-03-01" });
      const leave = await request(app).post(`${api}/staff/me/${organization.id}/${school.id}/hr/leave`).set("Authorization", `Bearer ${phase7StaffToken}`).send({ leaveType: "UNPAID", startDate: "2027-03-15", endDate: "2027-03-16", reason: "Family care" });
      const overlappingLeave = await request(app).post(`${api}/staff/me/${organization.id}/${school.id}/hr/leave`).set("Authorization", `Bearer ${phase7StaffToken}`).send({ leaveType: "Annual", startDate: "2027-03-16", endDate: "2027-03-17", reason: "Overlapping request" });
      const leaveId = leave.body.data?.id as string;
      const selfApproval = await request(app).post(`${hrBase}/leave/${leaveId}/review`).set("Authorization", `Bearer ${phase7StaffToken}`).send({ status: "APPROVED" });
      const leaveApproval = await request(app).post(`${hrBase}/leave/${leaveId}/review`).set("Authorization", `Bearer ${ownerToken}`).send({ status: "APPROVED", reviewNote: "Approved by independent school administrator" });
      if (!(invalidLeave.status === 400 && leave.status === 201 && Number(leave.body.data?.days) === 2 && overlappingLeave.status === 409 && selfApproval.status === 403 && leaveApproval.status === 200)) console.log("Phase 7 leave responses:", { invalid: { status: invalidLeave.status, body: invalidLeave.body }, leave: { status: leave.status, body: leave.body }, overlap: { status: overlappingLeave.status, body: overlappingLeave.body }, selfApproval: { status: selfApproval.status, body: selfApproval.body }, approval: { status: leaveApproval.status, body: leaveApproval.body } });
      report("staff leave uses strict dates, school working days, overlap protection and independent approval", invalidLeave.status === 400 && leave.status === 201 && Number(leave.body.data?.days) === 2 && overlappingLeave.status === 409 && selfApproval.status === 403 && leaveApproval.status === 200);

      const payrollRun = await request(app).post(`${payrollBase}/runs`).set("Authorization", `Bearer ${phase5ReviewerToken}`).send({ periodYear: 2027, periodMonth: 3 });
      const payrollRunId = payrollRun.body.data?.id as string;
      const payrollRunItems = payrollRun.body.data?.items as Array<{ staffMemberId: string; baseSalary: number; earnings: number; deductions: number; netPay: number; periodWorkingDays: number; paidDays: number; unpaidLeaveDays: number }> | undefined;
      const leaveItem = payrollRunItems?.find(item => item.staffMemberId === phase7Staff.first.id);
      const joinerItem = payrollRunItems?.find(item => item.staffMemberId === phase7Staff.second.id);
      const independentApproval = await request(app).post(`${payrollBase}/runs/${payrollRunId}/approve`).set("Authorization", `Bearer ${phase5ReviewerToken}`).send({});
      const payrollApproval = await request(app).post(`${payrollBase}/runs/${payrollRunId}/approve`).set("Authorization", `Bearer ${ownerToken}`).send({});
      const paidWithoutEvidence = await request(app).post(`${payrollBase}/runs/${payrollRunId}/pay`).set("Authorization", `Bearer ${ownerToken}`).send({});
      const payslips = await request(app).get(`${api}/staff/me/${organization.id}/${school.id}/payroll/payslips`).set("Authorization", `Bearer ${phase7StaffToken}`);
      const payrollAccounting = await withTenantContext(prisma, { organizationId: organization.id, schoolId: school.id, userId: ownerId }, async tx => ({ run: await tx.payrollRun.findFirst({ where: { id: payrollRunId }, select: { status: true, totalGross: true, totalDeductions: true, totalNet: true, approvedBy: true } }), journal: await tx.accountingJournalEntry.findFirst({ where: { organizationId: organization.id, schoolId: school.id, sourceType: "PAYROLL_ACCRUAL", sourceId: payrollRunId }, include: { lines: true } }), audits: await tx.auditLog.count({ where: { organizationId: organization.id, schoolId: school.id, resourceType: "PayrollRun", resourceId: payrollRunId, action: { in: ["payroll.run.generated", "payroll.run.approved"] } } }) }));
      const accrualBalanced = payrollAccounting.journal && payrollAccounting.journal.lines.reduce((sum, line) => sum + Math.round(Number(line.debit) * 100), 0) === payrollAccounting.journal.lines.reduce((sum, line) => sum + Math.round(Number(line.credit) * 100), 0);
      const phase7PayrollPassed = payrollRun.status === 201 && leaveItem?.periodWorkingDays === 23 && leaveItem.unpaidLeaveDays === 2 && leaveItem.paidDays === 21 && Number(leaveItem.baseSalary) === 30000 && Number(leaveItem.deductions) === 6208.7 && Number(leaveItem.netPay) === 29791.3 && Boolean(joinerItem && Number(joinerItem.baseSalary) < 30000 && joinerItem.paidDays < joinerItem.periodWorkingDays) && independentApproval.status === 403 && payrollApproval.status === 200 && paidWithoutEvidence.status === 400 && payrollAccounting.run?.status === "APPROVED" && payrollAccounting.run.approvedBy === ownerId && Boolean(accrualBalanced) && payrollAccounting.audits >= 2 && payslips.status === 200 && payslips.body.data?.some((item: { staffMemberId: string; baseSalary: number; unpaidLeaveDays: number }) => item.staffMemberId === phase7Staff.first.id && Number(item.baseSalary) === 30000 && item.unpaidLeaveDays === 2);
      if (!phase7PayrollPassed) console.log("Phase 7 payroll evidence:", JSON.stringify({ run: { status: payrollRun.status, body: payrollRun.body }, leaveItem, joinerItem, independentApproval: { status: independentApproval.status, body: independentApproval.body }, approval: { status: payrollApproval.status, body: payrollApproval.body }, paidWithoutEvidence: { status: paidWithoutEvidence.status, body: paidWithoutEvidence.body }, accounting: { run: payrollAccounting.run, journal: payrollAccounting.journal, audits: payrollAccounting.audits, balanced: accrualBalanced }, payslips: { status: payslips.status, body: payslips.body } }));
      report("payroll prorates employment and unpaid leave, rejects self approval, accrues a balanced journal, exposes a linked payslip and refuses unsupported payout", phase7PayrollPassed);
      console.log("P598 Phase 7 restricted-role payroll/leave acceptance: PASS");
    }
  }

  if (process.env.RUN_PHASE4_ACCEPTANCE === "true") {
    const sourceEnrollment = enrollmentAndFamily.enrollments.find(row => row.status === "ENROLLED");
    const nextYear = await request(app).post(`${schoolPath}/academic-years`).set("Authorization", `Bearer ${ownerToken}`).send({ name: "2027–28", code: "2027-28", startsOn: "2027-04-01", endsOn: "2028-03-31", makeCurrent: false });
    const nextYearId = nextYear.body.data?.id as string;
    const targetB = await request(app).post(`${admissionPath}/capacities`).set("Authorization", `Bearer ${ownerToken}`).send({ academicYearId: nextYearId, gradeLevelId: gradeId, sectionName: "B", capacity: 1 });
    const targetC = await request(app).post(`${admissionPath}/capacities`).set("Authorization", `Bearer ${ownerToken}`).send({ academicYearId: nextYearId, gradeLevelId: gradeId, sectionName: "C", capacity: 1 });
    const studentPath = `${api}/${organization.id}/${school.id}/students/${studentId}`;
    const promotion = sourceEnrollment ? await request(app).post(`${studentPath}/enrollments/${sourceEnrollment.id}/promote`).set("Authorization", `Bearer ${ownerToken}`).send({ academicYearId: nextYearId, gradeLevelId: gradeId, sectionName: "B", rollNumber: "P4-01", enrolledOn: "2027-04-01", reason: "Year-end promotion" }) : null;
    const promotionRetry = sourceEnrollment ? await request(app).post(`${studentPath}/enrollments/${sourceEnrollment.id}/promote`).set("Authorization", `Bearer ${ownerToken}`).send({ academicYearId: nextYearId, gradeLevelId: gradeId, sectionName: "B", rollNumber: "P4-01", enrolledOn: "2027-04-01", reason: "Year-end promotion" }) : null;
    const targetEnrollmentId = promotion?.body.data?.id as string | undefined;
    const reassignment = targetEnrollmentId ? await request(app).patch(`${studentPath}/enrollments/${targetEnrollmentId}/assignment`).set("Authorization", `Bearer ${ownerToken}`).send({ gradeLevelId: gradeId, sectionName: "C", rollNumber: "P4-02" }) : null;
    report("promotion atomically closes the old year, claims the target seat, and reconciles retry", nextYear.status === 201 && targetB.status === 201 && sourceEnrollment !== undefined && promotion?.status === 201 && promotionRetry?.status === 200 && promotionRetry.body.data?.id === targetEnrollmentId);
    report("active student can be reassigned to a new class/section with capacity checks", targetC.status === 201 && reassignment?.status === 200 && reassignment.body.data?.sectionName === "C");
    studentUserId = `p4-student-${randomUUID()}`;
    await prisma.user.create({ data: { id: studentUserId, email: `p4-student-${randomUUID()}@example.invalid`, displayName: "Phase 4 Student", passwordHash: "unused-acceptance-password-hash", emailVerifiedAt: new Date() } });
    await prisma.userSession.create({ data: { id: studentSessionId, userId: studentUserId, refreshTokenHash: randomUUID(), expiresAt: new Date(Date.now() + 60 * 60 * 1000) } });
    await withTenantContext(prisma, { organizationId: organization.id, schoolId: school.id, userId: ownerId }, tx => tx.studentAccountLink.create({ data: { organizationId: organization.id, schoolId: school.id, studentId, userId: studentUserId, linkedBy: ownerId } }));
    const studentToken = await issueAccessToken({ sub: studentUserId, sessionId: studentSessionId });
    const activeStudentSchools = await request(app).get(`${api}/students/me/schools`).set("Authorization", `Bearer ${studentToken}`);
    if (activeStudentSchools.status !== 200 || !activeStudentSchools.body.data?.some((item: { student: { id: string } }) => item.student.id === studentId)) {
      const linkProbe = await withTenantContext(prisma, { organizationId: organization.id, schoolId: school.id, userId: ownerId }, tx => tx.studentAccountLink.findFirst({ where: { studentId, userId: studentUserId, isActive: true } }));
      const tenantProbe = await withTenantContext(prisma, { organizationId: organization.id, schoolId: school.id, userId: studentUserId }, async tx => ({ school: await tx.school.findFirst({ where: { id: school.id, organizationId: organization.id, isActive: true }, select: { id: true } }), organization: await tx.organization.findFirst({ where: { id: organization.id, isActive: true }, select: { id: true } }), student: await tx.student.findFirst({ where: { id: studentId, organizationId: organization.id, schoolId: school.id, status: "ACTIVE" }, select: { id: true } }) }));
      console.log("Active student school response:", activeStudentSchools.status, activeStudentSchools.body.error, activeStudentSchools.body.data, Boolean(linkProbe), tenantProbe);
    }
    report("student app discovers the active linked student after promotion", activeStudentSchools.status === 200 && activeStudentSchools.body.data?.some((item: { student: { id: string } }) => item.student.id === studentId));
    const transferred = await request(app).post(`${studentPath}/status`).set("Authorization", `Bearer ${ownerToken}`).send({ toStatus: "TRANSFERRED", reason: "Family relocated to another city", effectiveAt: "2027-06-30" });
    const exitedStudentSchools = await request(app).get(`${api}/students/me/schools`).set("Authorization", `Bearer ${studentToken}`);
    await prisma.userSession.create({ data: { id: parentSessionId, userId: parentUserId, refreshTokenHash: randomUUID(), expiresAt: new Date(Date.now() + 60 * 60 * 1000) } });
    const parentToken = await issueAccessToken({ sub: parentUserId, sessionId: parentSessionId });
    const parentChildren = await request(app).get(`${api}/parents/${organization.id}/${school.id}/portal/children`).set("Authorization", `Bearer ${parentToken}`);
    const familyChild = (parentChildren.body.data || []).find((item: { id: string }) => item.id === studentId);
    if (parentChildren.status !== 200 || !familyChild || exitedStudentSchools.body.data?.some((item: { student: { id: string } }) => item.student.id === studentId)) console.log("Phase 4 family/student response:", parentChildren.status, parentChildren.body.error, familyChild, exitedStudentSchools.status, exitedStudentSchools.body.data);
    const phase4Snapshot = await withTenantContext(prisma, { organizationId: organization.id, schoolId: school.id, userId: ownerId }, async tx => {
      const [student, enrollments, history, capacities, guardianLinks, audit] = await Promise.all([
        tx.student.findFirst({ where: { id: studentId, organizationId: organization.id, schoolId: school.id } }),
        tx.studentEnrollment.findMany({ where: { studentId, organizationId: organization.id, schoolId: school.id }, orderBy: { enrolledOn: "asc" } }),
        tx.studentStatusHistory.findMany({ where: { studentId, organizationId: organization.id, schoolId: school.id } }),
        tx.gradeSectionCapacity.findMany({ where: { organizationId: organization.id, schoolId: school.id, academicYearId: { in: [yearId, nextYearId] } } }),
        tx.studentGuardian.findMany({ where: { studentId, organizationId: organization.id, schoolId: school.id } }),
        tx.auditLog.findMany({ where: { organizationId: organization.id, schoolId: school.id, resourceType: "StudentEnrollment", resourceId: targetEnrollmentId } })
      ]);
      return { student, enrollments, history, capacities, guardianLinks, audit };
    });
    const seat = (academicYearId: string, sectionName: string) => phase4Snapshot.capacities.find(row => row.academicYearId === academicYearId && row.sectionName === sectionName)?.enrolledSeats;
    report("transfer closes active enrollment, returns section seats, and preserves guardian link plus audit/history", transferred.status === 201 && phase4Snapshot.student?.status === "TRANSFERRED" && phase4Snapshot.enrollments.every(row => row.status !== "ENROLLED") && seat(yearId, "A") === 0 && seat(nextYearId, "B") === 0 && seat(nextYearId, "C") === 0 && phase4Snapshot.history.some(row => row.toStatus === "TRANSFERRED") && phase4Snapshot.audit.some(row => row.action === "student.enrollment.promoted") && phase4Snapshot.guardianLinks.length === 1);
    report("parent family view reflects transfer date and student app access is removed", familyChild?.status === "TRANSFERRED" && String(familyChild.leavingDate).startsWith("2027-06-30") && exitedStudentSchools.status === 200 && !exitedStudentSchools.body.data?.some((item: { student: { id: string } }) => item.student.id === studentId));
    console.log("P593 Phase 4 restricted-role student/family lifecycle acceptance: PASS");
  }
  console.log("P592 Phase 3 restricted-role admission-to-enrollment acceptance: PASS");
} finally {
  globalThis.fetch = originalFetch;
  await prisma.userSession.deleteMany({ where: { id: { in: [ownerSessionId, deniedSessionId, parentSessionId, studentSessionId, ...phase5SessionIds, ...phase7SessionIds] } } }).catch(() => undefined);
  await prisma.user.deleteMany({ where: { id: { in: [ownerId, deniedUserId, ...(parentUserId ? [parentUserId] : []), ...(studentUserId ? [studentUserId] : []), ...phase5UserIds, ...phase7UserIds] } } }).catch(() => undefined);
  await prisma.$disconnect();
  await new Promise<void>(resolve => objectServer.close(() => resolve()));
}
// Imported worker/provider clients may retain Redis handles; this acceptance is
// a one-shot process, so exit after all explicit cleanup has completed.
await new Promise<void>(resolve => setTimeout(resolve, 100));
process.exit(0);
