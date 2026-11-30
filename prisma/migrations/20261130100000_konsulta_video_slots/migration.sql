-- Konsulta video calls take a slot of the clinic schedule, agreed by both Doc and the patient; reminder before the call.
ALTER TABLE "ConsultSession" ADD COLUMN "videoEndAt" TIMESTAMP(3);
ALTER TABLE "ConsultSession" ADD COLUMN "videoRemindedAt" TIMESTAMP(3);
ALTER TABLE "ConsultSession" ADD COLUMN "videoStatus" TEXT;
ALTER TABLE "ConsultSession" ADD COLUMN "videoOptions" TEXT;
ALTER TABLE "ConsultSession" ADD COLUMN "videoProposedAt" TIMESTAMP(3);
ALTER TABLE "ConsultSession" ADD COLUMN "videoNoteEnc" TEXT;
CREATE INDEX "ConsultSession_videoAt_idx" ON "ConsultSession"("videoAt");
-- Calls scheduled before this change were set by Doc directly: keep them as agreed.
UPDATE "ConsultSession" SET "videoStatus" = 'CONFIRMED' WHERE "videoAt" IS NOT NULL;
