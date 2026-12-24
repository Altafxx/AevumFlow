-- AlterTable
ALTER TABLE "Video" ADD COLUMN "storageBytes" BIGINT;

-- CreateIndex
CREATE INDEX "Video_visibility_trashedAt_createdAt_idx" ON "Video"("visibility", "trashedAt", "createdAt");

-- CreateIndex
CREATE INDEX "Video_folderID_idx" ON "Video"("folderID");

-- CreateIndex
CREATE INDEX "Video_ownerId_idx" ON "Video"("ownerId");

-- CreateIndex
CREATE INDEX "PlaybackDedupe_countedAt_idx" ON "PlaybackDedupe"("countedAt");
