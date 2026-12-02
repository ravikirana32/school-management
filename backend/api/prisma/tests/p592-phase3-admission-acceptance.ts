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
    const copySource = decodeURIComponent(String(req.headers["x-amz-copy-source"] || "")).replace(/^\//, "").split("/").slice(1).join("/");
    const source = objects.get(copySource);
    if (!source) { res.writeHead(404).end(); return; }
    objects.set(key, source);
    res.writeHead(200, { "content-type": "application/xml" }).end("<CopyObjectResult><ETag>\"phase3\"</ETag></CopyObjectResult>");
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

const [{ prisma }, { organizationRouter }, { schoolConfigRouter }, { curriculumRouter }, { admissionRouter }, { admissionPublicRouter }, { documentScanRouter }, { parentRouter }, { studentRouter }, { decryptInvitationPayload }, { issueAccessToken }, { withTenantContext }, { hasSchoolPermission }] = await Promise.all([
  import("../../src/lib/prisma.js"),
  import("../../src/modules/organizations/organization.routes.js"),
  import("../../src/modules/schools/school-config.routes.js"),
  import("../../src/modules/curriculum/curriculum.routes.js"),
  import("../../src/modules/admissions/admission.routes.js"),
  import("../../src/modules/admissions/admission.public.routes.js"),
  import("../../src/modules/documents/document.routes.js"),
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
let studentUserId = "";
const studentSessionId = `p4-student-session-${randomUUID()}`;
const applicantEmail = `p3-family-${randomUUID()}@example.invalid`;
const organizationSlug = `phase3-${randomUUID().slice(0, 12)}`;
const schoolCode = `P3-${randomUUID().slice(0, 8).toUpperCase()}`;
const app = express();
app.use(express.json({ verify: (req, _res, buffer) => { (req as Request & { rawBody?: Buffer }).rawBody = Buffer.from(buffer); } }));
app.use("/api/v1/organizations", organizationRouter);
app.use("/api/v1/schools", schoolConfigRouter);
app.use("/api/v1/curriculum", curriculumRouter);
app.use("/api/v1", documentScanRouter);
app.use("/api/v1", parentRouter);
app.use("/api/v1/parents", parentRouter);
app.use("/api/v1", admissionPublicRouter);
app.use("/api/v1", admissionRouter);
app.use("/api/v1", studentRouter);
const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  const status = typeof error === "object" && error !== null && "status" in error ? Number(error.status) : 500;
  return res.status(status >= 400 && status <= 599 ? status : 500).json({ error: error instanceof Error ? error.message : "Request failed" });
};
app.use(errorHandler);
const ownerToken = await issueAccessToken({ sub: ownerId, sessionId: ownerSessionId });
let deliveredCode = "";
const originalFetch = globalThis.fetch;
globalThis.fetch = async (_input, init) => {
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
  await prisma.userSession.deleteMany({ where: { id: { in: [ownerSessionId, deniedSessionId, parentSessionId, studentSessionId] } } }).catch(() => undefined);
  await prisma.user.deleteMany({ where: { id: { in: [ownerId, deniedUserId, ...(parentUserId ? [parentUserId] : []), ...(studentUserId ? [studentUserId] : [])] } } }).catch(() => undefined);
  await prisma.$disconnect();
  await new Promise<void>(resolve => objectServer.close(() => resolve()));
}
// Imported worker/provider clients may retain Redis handles; this acceptance is
// a one-shot process, so exit after all explicit cleanup has completed.
await new Promise<void>(resolve => setTimeout(resolve, 100));
process.exit(0);
