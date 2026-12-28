-- AlterTable
ALTER TABLE "canonical_items" ADD COLUMN     "category" TEXT;

-- AlterTable
ALTER TABLE "family_items" ADD COLUMN     "category" TEXT,
ADD COLUMN     "location" TEXT;
