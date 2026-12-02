-- P599: capture who submitted staff leave so approval independence is enforceable.
ALTER TABLE "HRLeaveRequest" ADD COLUMN "requestedBy" TEXT;
CREATE INDEX "HRLeaveRequest_org_school_requestedBy_idx" ON "HRLeaveRequest"("organizationId", "schoolId", "requestedBy");
