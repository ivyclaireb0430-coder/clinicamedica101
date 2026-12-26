-- Owner, Dec 20 2026: see where Messenger leads drop off. When a chat's booking or konsulta link was first opened.
ALTER TABLE "Conversation" ADD COLUMN "linkOpenedAt" TIMESTAMP(3);
ALTER TABLE "Conversation" ADD COLUMN "linkOpens" INTEGER NOT NULL DEFAULT 0;
