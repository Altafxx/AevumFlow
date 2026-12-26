-- CreateTable
CREATE TABLE "ProcessingJob" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "videoId" INTEGER NOT NULL,
    "type" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "stage" TEXT,
    "error" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "startedAt" DATETIME,
    "completedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ProcessingJob_videoId_fkey" FOREIGN KEY ("videoId") REFERENCES "Video" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "ProcessingJob_videoId_type_key" ON "ProcessingJob"("videoId", "type");

-- CreateIndex
CREATE INDEX "ProcessingJob_type_status_createdAt_idx" ON "ProcessingJob"("type", "status", "createdAt");

-- Backfill any videos still marked as processing so the workers pick them up.
INSERT OR IGNORE INTO "ProcessingJob" ("videoId", "type", "status", "createdAt", "updatedAt")
SELECT "id", 'THUMBNAIL', 'PENDING', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER), CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)
FROM "Video"
WHERE "isProcessing" = 1;

INSERT OR IGNORE INTO "ProcessingJob" ("videoId", "type", "status", "createdAt", "updatedAt")
SELECT "id", 'ENCODE', 'PENDING', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER), CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)
FROM "Video"
WHERE "isProcessing" = 1;
