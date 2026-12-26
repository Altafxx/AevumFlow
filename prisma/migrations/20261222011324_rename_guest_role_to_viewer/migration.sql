-- Convert existing GUEST rows to VIEWER
UPDATE "User" SET "role" = 'VIEWER' WHERE "role" = 'GUEST';
UPDATE "RolePermission" SET "role" = 'VIEWER' WHERE "role" = 'GUEST';

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT,
    "email" TEXT,
    "hashedPassword" TEXT,
    "emailVerified" DATETIME,
    "image" TEXT,
    "role" TEXT NOT NULL DEFAULT 'VIEWER'
);
INSERT INTO "new_User" ("email", "emailVerified", "hashedPassword", "id", "image", "name", "role") SELECT "email", "emailVerified", "hashedPassword", "id", "image", "name", "role" FROM "User";
DROP TABLE "User";
ALTER TABLE "new_User" RENAME TO "User";
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
