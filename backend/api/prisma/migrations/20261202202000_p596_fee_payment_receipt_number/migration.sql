-- P596: persist the formal receipt number on its payment for legacy API consumers.
ALTER TABLE "StudentFeePayment" ADD COLUMN IF NOT EXISTS "receiptNumber" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "StudentFeePayment_schoolId_receiptNumber_key"
  ON "StudentFeePayment"("schoolId", "receiptNumber");
