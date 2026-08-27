-- AlterTable
ALTER TABLE "accounts" ADD COLUMN     "status_reason" TEXT,
ADD COLUMN     "status_updated_at" TIMESTAMP(3),
ADD COLUMN     "status_updated_by" TEXT;
