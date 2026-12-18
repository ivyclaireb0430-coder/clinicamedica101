-- Online konsulta inside Messenger (Owner, Dec 18 2026)
ALTER TABLE "Conversation" ADD COLUMN "konsultaState" TEXT;
ALTER TABLE "ConsultSession" ADD COLUMN "messengerSyncAt" TIMESTAMP(3);
ALTER TABLE "ConsultSession" ADD COLUMN "messengerAckAt" TIMESTAMP(3);
