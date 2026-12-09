-- Owner, Dec 9 2026: automatic follow-ups (day 1 in Messenger, day 3 by SMS/email) for leads who chatted but didn't book.
ALTER TABLE "Lead" ADD COLUMN "nudgeCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Lead" ADD COLUMN "lastNudgeAt" TIMESTAMP(3);
