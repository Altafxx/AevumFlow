-- CreateTable
CREATE TABLE "Workspace" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Workspace_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "WorkspaceMember" (
    "workspaceId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("workspaceId", "userId"),
    CONSTRAINT "WorkspaceMember_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "WorkspaceMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "WorkspaceInvite" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "workspaceId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "email" TEXT,
    "role" TEXT NOT NULL,
    "invitedById" TEXT,
    "expiresAt" DATETIME NOT NULL,
    "acceptedAt" DATETIME,
    "revokedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WorkspaceInvite_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- Every existing account gets a personal workspace that it owns.
-- DateTime columns hold epoch milliseconds, like the rest of this database.
INSERT INTO "Workspace" ("id", "name", "ownerId", "createdAt")
SELECT
    'ws_' || "id",
    COALESCE(NULLIF(TRIM("name"), ''), NULLIF(TRIM("email"), ''), 'My') || '''s workspace',
    "id",
    CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)
FROM "User";

INSERT INTO "WorkspaceMember" ("workspaceId", "userId", "role", "createdAt")
SELECT 'ws_' || "id", "id", 'OWNER', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)
FROM "User";

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Folder" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "isPublic" BOOLEAN NOT NULL DEFAULT true,
    "allowedUsers" TEXT,
    "ownerId" TEXT,
    "workspaceId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Folder_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Folder_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
-- A folder moves into its owner's workspace. An ownerless folder goes to the super admin's.
INSERT INTO "new_Folder" ("allowedUsers", "createdAt", "id", "isPublic", "name", "ownerId", "path", "updatedAt", "workspaceId")
SELECT "allowedUsers", "createdAt", "id", "isPublic", "name", "ownerId", "path", "updatedAt",
    COALESCE('ws_' || "ownerId", (SELECT 'ws_' || "id" FROM "User" WHERE "role" = 'SUPER_ADMIN' LIMIT 1))
FROM "Folder";
DROP TABLE "Folder";
ALTER TABLE "new_Folder" RENAME TO "Folder";
CREATE UNIQUE INDEX "Folder_path_key" ON "Folder"("path");
CREATE UNIQUE INDEX "Folder_workspaceId_name_key" ON "Folder"("workspaceId", "name");
CREATE TABLE "new_Video" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "title" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "thumbnail" TEXT,
    "description" TEXT,
    "folderID" INTEGER,
    "isProcessing" BOOLEAN NOT NULL DEFAULT true,
    "isReady" BOOLEAN NOT NULL DEFAULT false,
    "isPublic" BOOLEAN NOT NULL DEFAULT true,
    "allowedUsers" TEXT,
    "ownerId" TEXT,
    "workspaceId" TEXT NOT NULL,
    "viewCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Video_folderID_fkey" FOREIGN KEY ("folderID") REFERENCES "Folder" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Video_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Video_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
-- A video in a folder follows the folder's workspace. Otherwise it follows its owner.
INSERT INTO "new_Video" ("allowedUsers", "createdAt", "description", "filename", "folderID", "id", "isProcessing", "isPublic", "isReady", "ownerId", "path", "thumbnail", "title", "viewCount", "workspaceId")
SELECT v."allowedUsers", v."createdAt", v."description", v."filename", v."folderID", v."id", v."isProcessing", v."isPublic", v."isReady", v."ownerId", v."path", v."thumbnail", v."title", v."viewCount",
    COALESCE(
        (SELECT f."workspaceId" FROM "Folder" f WHERE f."id" = v."folderID"),
        'ws_' || v."ownerId",
        (SELECT 'ws_' || "id" FROM "User" WHERE "role" = 'SUPER_ADMIN' LIMIT 1)
    )
FROM "Video" v;
DROP TABLE "Video";
ALTER TABLE "new_Video" RENAME TO "Video";
CREATE INDEX "Video_workspaceId_idx" ON "Video"("workspaceId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "Workspace_ownerId_idx" ON "Workspace"("ownerId");

-- CreateIndex
CREATE INDEX "WorkspaceMember_userId_idx" ON "WorkspaceMember"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "WorkspaceInvite_tokenHash_key" ON "WorkspaceInvite"("tokenHash");

-- CreateIndex
CREATE INDEX "WorkspaceInvite_workspaceId_idx" ON "WorkspaceInvite"("workspaceId");
