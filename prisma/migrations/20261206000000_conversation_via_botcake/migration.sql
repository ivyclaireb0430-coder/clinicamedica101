-- AlterTable
ALTER TABLE "Conversation" ADD COLUMN "viaBotcake" BOOLEAN NOT NULL DEFAULT false;

-- Backfill: Botcake chats are the ones whose patient messages have no Messenger message id.
UPDATE "Conversation" c SET "viaBotcake" = true
WHERE EXISTS (SELECT 1 FROM "Message" m WHERE m."conversationId" = c."id" AND m."direction"::text = 'IN' AND m."mid" IS NULL)
  AND NOT EXISTS (SELECT 1 FROM "Message" m WHERE m."conversationId" = c."id" AND m."direction"::text = 'IN' AND m."mid" IS NOT NULL);
