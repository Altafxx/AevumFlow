-- AlterTable
ALTER TABLE "ApiKey" ADD COLUMN "expiresAt" DATETIME;

-- Existing keys follow the same default: three months after they were created.
UPDATE "ApiKey"
SET "expiresAt" = strftime('%Y-%m-%dT%H:%M:%fZ', "createdAt", '+3 months')
WHERE "expiresAt" IS NULL;
