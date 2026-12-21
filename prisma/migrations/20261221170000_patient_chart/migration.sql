-- AlterTable
ALTER TABLE "Attachment" ADD COLUMN     "chartEntryId" TEXT;

-- CreateTable
CREATE TABLE "ChartEntry" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "appointmentId" TEXT,
    "date" TEXT NOT NULL,
    "noteEnc" TEXT,
    "authorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChartEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ChartEntry_patientId_date_idx" ON "ChartEntry"("patientId", "date");

-- AddForeignKey
ALTER TABLE "ChartEntry" ADD CONSTRAINT "ChartEntry_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChartEntry" ADD CONSTRAINT "ChartEntry_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_chartEntryId_fkey" FOREIGN KEY ("chartEntryId") REFERENCES "ChartEntry"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- AI-read text of chart files, for search
ALTER TABLE "Attachment" ADD COLUMN "textEnc" TEXT;
ALTER TABLE "Attachment" ADD COLUMN "textStatus" TEXT;
