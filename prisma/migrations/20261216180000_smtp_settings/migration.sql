ALTER TABLE "SiteSettings" ADD COLUMN "smtpHost" TEXT;
ALTER TABLE "SiteSettings" ADD COLUMN "smtpPort" INTEGER;
ALTER TABLE "SiteSettings" ADD COLUMN "smtpSecure" BOOLEAN;
ALTER TABLE "SiteSettings" ADD COLUMN "smtpUser" TEXT;
ALTER TABLE "SiteSettings" ADD COLUMN "smtpPassword" TEXT;
ALTER TABLE "SiteSettings" ADD COLUMN "smtpFrom" TEXT;
ALTER TABLE "SiteSettings" ADD COLUMN "smtpTlsRejectUnauthorized" BOOLEAN NOT NULL DEFAULT true;
