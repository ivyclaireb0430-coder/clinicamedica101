-- CreateTable
CREATE TABLE "ConsultPayment" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "amountPhp" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'UNPAID',
    "method" TEXT NOT NULL DEFAULT 'GCASH',
    "reference" TEXT,
    "proofKey" TEXT,
    "proofMime" TEXT,
    "submittedAt" TIMESTAMP(3),
    "reviewedAt" TIMESTAMP(3),
    "reviewedById" TEXT,
    "rejectReason" TEXT,
    "billingPaymentId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConsultPayment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ConsultPayment_proofKey_key" ON "ConsultPayment"("proofKey");
CREATE UNIQUE INDEX "ConsultPayment_billingPaymentId_key" ON "ConsultPayment"("billingPaymentId");
CREATE UNIQUE INDEX "ConsultPayment_sessionId_kind_key" ON "ConsultPayment"("sessionId", "kind");
CREATE INDEX "ConsultPayment_status_submittedAt_idx" ON "ConsultPayment"("status", "submittedAt");

-- AddForeignKey
ALTER TABLE "ConsultPayment" ADD CONSTRAINT "ConsultPayment_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "ConsultSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
