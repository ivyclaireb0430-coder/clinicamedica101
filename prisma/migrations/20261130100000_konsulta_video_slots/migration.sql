-- Konsulta video calls take a slot of the clinic schedule; reminder before the call.
ALTER TABLE "ConsultSession" ADD COLUMN "videoEndAt" TIMESTAMP(3);
ALTER TABLE "ConsultSession" ADD COLUMN "videoRemindedAt" TIMESTAMP(3);
CREATE INDEX "ConsultSession_videoAt_idx" ON "ConsultSession"("videoAt");
