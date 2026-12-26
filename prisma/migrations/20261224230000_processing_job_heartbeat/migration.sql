-- AlterTable: workers heartbeat RUNNING jobs so replicas only re-queue abandoned ones
ALTER TABLE "ProcessingJob" ADD COLUMN "heartbeatAt" DATETIME;
