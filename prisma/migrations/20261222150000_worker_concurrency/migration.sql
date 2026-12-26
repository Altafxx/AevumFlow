-- AlterTable
ALTER TABLE "SiteSettings" ADD COLUMN "encodeWorkerConcurrency" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "SiteSettings" ADD COLUMN "thumbnailWorkerConcurrency" INTEGER NOT NULL DEFAULT 1;
