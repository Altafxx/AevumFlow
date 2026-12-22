-- CreateTable
CREATE TABLE "VideoAllowedUser" (
    "videoId" INTEGER NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("videoId", "userId"),
    CONSTRAINT "VideoAllowedUser_videoId_fkey" FOREIGN KEY ("videoId") REFERENCES "Video" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "VideoAllowedUser_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "VideoAllowedUser_userId_idx" ON "VideoAllowedUser"("userId");

-- The old JSON list only ever matched a viewer's exact user ID, so only entries naming an
-- existing user grant anything. Public videos ignore the list.
-- DateTime columns hold epoch milliseconds, like the rest of this database.
INSERT OR IGNORE INTO "VideoAllowedUser" ("videoId", "userId", "createdAt")
SELECT v."id", u."id", CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)
FROM "Video" v
JOIN json_each(CASE WHEN json_valid(v."allowedUsers") THEN v."allowedUsers" ELSE '[]' END) j
JOIN "User" u ON u."id" = j."value"
WHERE v."visibility" <> 'PUBLIC';

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Video" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "publicId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "thumbnail" TEXT,
    "description" TEXT,
    "folderID" INTEGER,
    "isProcessing" BOOLEAN NOT NULL DEFAULT true,
    "isReady" BOOLEAN NOT NULL DEFAULT false,
    "visibility" TEXT NOT NULL DEFAULT 'WORKSPACE',
    "ownerId" TEXT,
    "workspaceId" TEXT NOT NULL,
    "viewCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Video_folderID_fkey" FOREIGN KEY ("folderID") REFERENCES "Folder" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Video_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Video_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Video" ("createdAt", "description", "filename", "folderID", "id", "isProcessing", "isReady", "ownerId", "path", "publicId", "thumbnail", "title", "viewCount", "visibility", "workspaceId") SELECT "createdAt", "description", "filename", "folderID", "id", "isProcessing", "isReady", "ownerId", "path", "publicId", "thumbnail", "title", "viewCount", "visibility", "workspaceId" FROM "Video";
DROP TABLE "Video";
ALTER TABLE "new_Video" RENAME TO "Video";
CREATE UNIQUE INDEX "Video_publicId_key" ON "Video"("publicId");
CREATE INDEX "Video_workspaceId_idx" ON "Video"("workspaceId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
