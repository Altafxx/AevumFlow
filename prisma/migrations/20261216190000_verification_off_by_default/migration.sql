-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_SiteSettings" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "requireEmailVerification" BOOLEAN NOT NULL DEFAULT false,
    "homeHoverPreview" TEXT NOT NULL DEFAULT 'zoom',
    "smtpHost" TEXT,
    "smtpPort" INTEGER,
    "smtpSecure" BOOLEAN,
    "smtpUser" TEXT,
    "smtpPassword" TEXT,
    "smtpFrom" TEXT,
    "smtpTlsRejectUnauthorized" BOOLEAN NOT NULL DEFAULT true
);
INSERT INTO "new_SiteSettings" ("homeHoverPreview", "id", "requireEmailVerification", "smtpFrom", "smtpHost", "smtpPassword", "smtpPort", "smtpSecure", "smtpTlsRejectUnauthorized", "smtpUser") SELECT "homeHoverPreview", "id", "requireEmailVerification", "smtpFrom", "smtpHost", "smtpPassword", "smtpPort", "smtpSecure", "smtpTlsRejectUnauthorized", "smtpUser" FROM "SiteSettings";
DROP TABLE "SiteSettings";
ALTER TABLE "new_SiteSettings" RENAME TO "SiteSettings";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

UPDATE "SiteSettings" SET "requireEmailVerification" = false;
