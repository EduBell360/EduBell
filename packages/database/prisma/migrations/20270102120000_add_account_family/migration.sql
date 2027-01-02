-- CreateEnum
CREATE TYPE "FamilyRelation" AS ENUM ('FATHER', 'MOTHER', 'GRANDFATHER', 'GRANDMOTHER', 'UNCLE', 'AUNT', 'GUARDIAN', 'OTHER');

-- AlterTable
ALTER TABLE "accounts" ADD COLUMN "family_id" UUID,
ADD COLUMN "relation" "FamilyRelation";

-- CreateIndex
CREATE INDEX "accounts_family_id_idx" ON "accounts"("family_id");

-- AddForeignKey
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_family_id_fkey" FOREIGN KEY ("family_id") REFERENCES "accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
