-- Store cached storage as a plain number so it serializes to JSON. The cache refills on the next measurement.
-- DropColumn
ALTER TABLE "Video" DROP COLUMN "storageBytes";

-- AlterTable
ALTER TABLE "Video" ADD COLUMN "storageBytes" REAL;
