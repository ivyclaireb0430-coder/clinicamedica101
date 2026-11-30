-- AlterTable
ALTER TABLE "ConsultSession" ADD COLUMN "newInfoAt" TIMESTAMP(3),
ADD COLUMN "wantsVideo" BOOLEAN NOT NULL DEFAULT false;
