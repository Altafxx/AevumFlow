-- AlterTable: record the owning worker id so a restarting replica can immediately reclaim its own jobs
ALTER TABLE "ProcessingJob" ADD COLUMN "workerId" TEXT;
