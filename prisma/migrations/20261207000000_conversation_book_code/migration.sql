-- AlterTable
ALTER TABLE "Conversation" ADD COLUMN "bookCode" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Conversation_bookCode_key" ON "Conversation"("bookCode");
