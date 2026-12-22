/*
  Warnings:

  - Added the required column `content_hash` to the `extraction_runs` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "extraction_runs" ADD COLUMN     "content_hash" TEXT NOT NULL;

-- CreateIndex
CREATE INDEX "extraction_runs_content_hash_prompt_version_model_idx" ON "extraction_runs"("content_hash", "prompt_version", "model");
