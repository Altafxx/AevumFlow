-- CreateTable
CREATE TABLE "FolderMember" (
    "folderId" INTEGER NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("folderId", "userId"),
    CONSTRAINT "FolderMember_folderId_fkey" FOREIGN KEY ("folderId") REFERENCES "Folder" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "FolderMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "FolderMember_userId_idx" ON "FolderMember"("userId");

-- Folder members keep the old folder audience, limited to people in the folder's workspace.
-- DateTime columns hold epoch milliseconds, like the rest of this database.
-- The folder creator.
INSERT OR IGNORE INTO "FolderMember" ("folderId", "userId", "createdAt")
SELECT f."id", f."ownerId", CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)
FROM "Folder" f
JOIN "WorkspaceMember" m ON m."workspaceId" = f."workspaceId" AND m."userId" = f."ownerId";

-- A public folder was open to the whole workspace.
INSERT OR IGNORE INTO "FolderMember" ("folderId", "userId", "createdAt")
SELECT f."id", m."userId", CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)
FROM "Folder" f
JOIN "WorkspaceMember" m ON m."workspaceId" = f."workspaceId"
WHERE f."isPublic" = 1;

-- A private folder was open to its allowed list, which held user IDs or emails.
INSERT OR IGNORE INTO "FolderMember" ("folderId", "userId", "createdAt")
SELECT f."id", u."id", CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)
FROM "Folder" f
JOIN json_each(CASE WHEN json_valid(f."allowedUsers") THEN f."allowedUsers" ELSE '[]' END) j
JOIN "User" u ON u."id" = j."value" OR u."email" = LOWER(TRIM(j."value"))
JOIN "WorkspaceMember" m ON m."workspaceId" = f."workspaceId" AND m."userId" = u."id"
WHERE f."isPublic" = 0;

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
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
    "visibility" TEXT NOT NULL DEFAULT 'WORKSPACE',
    "allowedUsers" TEXT,
    "ownerId" TEXT,
    "workspaceId" TEXT NOT NULL,
    "viewCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Video_folderID_fkey" FOREIGN KEY ("folderID") REFERENCES "Folder" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Video_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Video_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
-- Nobody gains access: a private video stays with its uploader and allowed list, and a public
-- video in a private folder stays with that folder's members instead of showing on explore.
INSERT INTO "new_Video" ("allowedUsers", "createdAt", "description", "filename", "folderID", "id", "isProcessing", "isReady", "ownerId", "path", "thumbnail", "title", "viewCount", "visibility", "workspaceId")
SELECT v."allowedUsers", v."createdAt", v."description", v."filename", v."folderID", v."id", v."isProcessing", v."isReady", v."ownerId", v."path", v."thumbnail", v."title", v."viewCount",
    CASE
        WHEN v."isPublic" = 0 THEN 'PRIVATE'
        WHEN EXISTS (SELECT 1 FROM "Folder" f WHERE f."id" = v."folderID" AND f."isPublic" = 0) THEN 'FOLDER'
        ELSE 'PUBLIC'
    END,
    v."workspaceId"
FROM "Video" v;
DROP TABLE "Video";
ALTER TABLE "new_Video" RENAME TO "Video";
CREATE INDEX "Video_workspaceId_idx" ON "Video"("workspaceId");
CREATE TABLE "new_Folder" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "ownerId" TEXT,
    "workspaceId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Folder_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Folder_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Folder" ("createdAt", "id", "name", "ownerId", "path", "updatedAt", "workspaceId")
SELECT "createdAt", "id", "name", "ownerId", "path", "updatedAt", "workspaceId" FROM "Folder";
DROP TABLE "Folder";
ALTER TABLE "new_Folder" RENAME TO "Folder";
CREATE UNIQUE INDEX "Folder_path_key" ON "Folder"("path");
CREATE UNIQUE INDEX "Folder_workspaceId_name_key" ON "Folder"("workspaceId", "name");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
