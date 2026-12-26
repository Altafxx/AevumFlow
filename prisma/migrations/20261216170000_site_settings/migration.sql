CREATE TABLE "SiteSettings" (
    "id" INTEGER NOT NULL PRIMARY KEY,
    "requireEmailVerification" BOOLEAN NOT NULL DEFAULT true,
    "homeHoverPreview" TEXT NOT NULL DEFAULT 'zoom'
);

INSERT INTO "SiteSettings" ("id", "requireEmailVerification", "homeHoverPreview")
VALUES (1, 1, 'zoom');
