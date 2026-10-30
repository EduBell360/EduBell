-- AlterEnum
ALTER TYPE "InputSourceType" ADD VALUE 'PASTED_TEXT';

-- AlterTable
ALTER TABLE "documents" ADD COLUMN     "raw_text" TEXT;
