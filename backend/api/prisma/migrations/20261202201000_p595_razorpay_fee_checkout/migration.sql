CREATE TABLE IF NOT EXISTS "SchoolFeeGatewayCheckout" (
  "id" TEXT PRIMARY KEY,
  "organizationId" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "chargeId" TEXT NOT NULL,
  "invoiceId" TEXT,
  "provider" TEXT NOT NULL DEFAULT 'RAZORPAY',
  "referenceId" TEXT NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "amount" DECIMAL(12,2) NOT NULL,
  "currency" VARCHAR(3) NOT NULL,
  "providerPaymentLinkId" TEXT UNIQUE,
  "providerPaymentId" TEXT UNIQUE,
  "checkoutUrl" TEXT,
  "status" VARCHAR(32) NOT NULL DEFAULT 'CREATING',
  "expiresAt" TIMESTAMPTZ,
  "paidAt" TIMESTAMPTZ,
  "createdBy" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SchoolFeeGatewayCheckout_amount_positive" CHECK ("amount" > 0),
  CONSTRAINT "SchoolFeeGatewayCheckout_currency_upper" CHECK ("currency" ~ '^[A-Z]{3}$'),
  CONSTRAINT "SchoolFeeGatewayCheckout_status_valid" CHECK ("status" IN ('CREATING','CREATED','PAID','FAILED','EXPIRED','CANCELLED','REVIEW_REQUIRED')),
  CONSTRAINT "SchoolFeeGatewayCheckout_charge_scope_fkey" FOREIGN KEY ("chargeId", "organizationId", "schoolId") REFERENCES "StudentFeeCharge"("id", "organizationId", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "SchoolFeeGatewayCheckout_invoice_scope_fkey" FOREIGN KEY ("invoiceId", "organizationId", "schoolId") REFERENCES "SchoolFeeInvoice"("id", "organizationId", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "SchoolFeeGatewayCheckout_tenant_key" UNIQUE ("id", "organizationId", "schoolId"),
  CONSTRAINT "SchoolFeeGatewayCheckout_reference_key" UNIQUE ("organizationId", "schoolId", "referenceId"),
  CONSTRAINT "SchoolFeeGatewayCheckout_idempotency_key" UNIQUE ("schoolId", "idempotencyKey")
);

CREATE INDEX IF NOT EXISTS "SchoolFeeGatewayCheckout_student_created_idx" ON "SchoolFeeGatewayCheckout"("organizationId", "schoolId", "studentId", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "SchoolFeeGatewayCheckout_charge_status_idx" ON "SchoolFeeGatewayCheckout"("organizationId", "schoolId", "chargeId", "status");
ALTER TABLE "SchoolFeeGatewayCheckout" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SchoolFeeGatewayCheckout" FORCE ROW LEVEL SECURITY;
CREATE POLICY "SchoolFeeGatewayCheckout_tenant_policy" ON "SchoolFeeGatewayCheckout"
  USING (current_setting('app.is_platform_admin', true) = 'true' OR ("organizationId" = current_setting('app.current_organization_id', true) AND "schoolId" = current_setting('app.current_school_id', true)))
  WITH CHECK (current_setting('app.is_platform_admin', true) = 'true' OR ("organizationId" = current_setting('app.current_organization_id', true) AND "schoolId" = current_setting('app.current_school_id', true)));

CREATE TABLE IF NOT EXISTS "SchoolFeeGatewayWebhookEvent" (
  "id" TEXT PRIMARY KEY,
  "organizationId" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "checkoutId" TEXT,
  "provider" TEXT NOT NULL DEFAULT 'RAZORPAY',
  "providerEventId" TEXT NOT NULL,
  "eventType" VARCHAR(100) NOT NULL,
  "payloadHash" VARCHAR(64) NOT NULL,
  "processingStatus" VARCHAR(24) NOT NULL DEFAULT 'RECEIVED',
  "lastErrorCode" VARCHAR(80),
  "receivedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "processedAt" TIMESTAMPTZ,
  CONSTRAINT "SchoolFeeGatewayWebhookEvent_status_valid" CHECK ("processingStatus" IN ('RECEIVED','PROCESSED','IGNORED','RETRYABLE_FAILURE','CONFLICT')),
  CONSTRAINT "SchoolFeeGatewayWebhookEvent_tenant_key" UNIQUE ("id", "organizationId", "schoolId"),
  CONSTRAINT "SchoolFeeGatewayWebhookEvent_provider_event_key" UNIQUE ("provider", "providerEventId"),
  CONSTRAINT "SchoolFeeGatewayWebhookEvent_checkout_scope_fkey" FOREIGN KEY ("checkoutId", "organizationId", "schoolId") REFERENCES "SchoolFeeGatewayCheckout"("id", "organizationId", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "SchoolFeeGatewayWebhookEvent_tenant_status_idx" ON "SchoolFeeGatewayWebhookEvent"("organizationId", "schoolId", "processingStatus", "receivedAt");
CREATE INDEX IF NOT EXISTS "SchoolFeeGatewayWebhookEvent_checkout_idx" ON "SchoolFeeGatewayWebhookEvent"("checkoutId");
ALTER TABLE "SchoolFeeGatewayWebhookEvent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SchoolFeeGatewayWebhookEvent" FORCE ROW LEVEL SECURITY;
CREATE POLICY "SchoolFeeGatewayWebhookEvent_tenant_policy" ON "SchoolFeeGatewayWebhookEvent"
  USING (current_setting('app.is_platform_admin', true) = 'true' OR ("organizationId" = current_setting('app.current_organization_id', true) AND "schoolId" = current_setting('app.current_school_id', true)))
  WITH CHECK (current_setting('app.is_platform_admin', true) = 'true' OR ("organizationId" = current_setting('app.current_organization_id', true) AND "schoolId" = current_setting('app.current_school_id', true)));
