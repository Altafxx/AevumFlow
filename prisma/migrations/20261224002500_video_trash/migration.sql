-- AlterTable
ALTER TABLE "Video" ADD COLUMN "trashedAt" DATETIME;

-- CreateIndex
CREATE INDEX "Video_trashedAt_idx" ON "Video"("trashedAt");
