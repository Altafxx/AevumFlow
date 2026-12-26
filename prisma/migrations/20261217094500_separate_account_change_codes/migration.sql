-- AlterTable
ALTER TABLE "SiteSettings" ADD COLUMN "requireEmailChangeCode" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "SiteSettings" ADD COLUMN "requirePasswordChangeCode" BOOLEAN NOT NULL DEFAULT true;

UPDATE "SiteSettings"
SET "requireEmailChangeCode" = "requireAccountChangeCode",
    "requirePasswordChangeCode" = "requireAccountChangeCode";

ALTER TABLE "SiteSettings" DROP COLUMN "requireAccountChangeCode";
