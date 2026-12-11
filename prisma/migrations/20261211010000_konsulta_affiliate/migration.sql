-- Owner, Dec 11 2026: affiliate / referral links for the online konsulta (/konsulta?c=<code>).
ALTER TABLE "ConsultSession" ADD COLUMN "campaignId" TEXT;
CREATE INDEX "ConsultSession_campaignId_idx" ON "ConsultSession"("campaignId");
ALTER TABLE "ConsultSession" ADD CONSTRAINT "ConsultSession_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Campaign" ADD COLUMN "commissionPct" INTEGER;
