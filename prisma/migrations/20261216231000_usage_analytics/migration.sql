-- AlterTable
ALTER TABLE "Video" ADD COLUMN "viewCount" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "ApiKey" ADD COLUMN "useCount" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "PlaybackDedupe" (
    "videoId" INTEGER NOT NULL,
    "viewerKey" TEXT NOT NULL,
    "countedAt" DATETIME NOT NULL,
    CONSTRAINT "PlaybackDedupe_videoId_fkey" FOREIGN KEY ("videoId") REFERENCES "Video" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    PRIMARY KEY ("videoId", "viewerKey")
);
