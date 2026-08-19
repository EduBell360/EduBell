/*
  Warnings:

  - You are about to drop the column `phone_number` on the `otp_challenges` table. All the data in the column will be lost.
  - Made the column `email` on table `accounts` required. This step will fail if there are existing NULL values in that column.
  - Added the required column `identifier` to the `otp_challenges` table without a default value. This is not possible if the table is not empty.

*/
-- CreateEnum
CREATE TYPE "OtpChannel" AS ENUM ('PHONE', 'EMAIL');

-- DropIndex
DROP INDEX "otp_challenges_phone_number_idx";

-- AlterTable
ALTER TABLE "accounts" ALTER COLUMN "email" SET NOT NULL;

-- AlterTable
ALTER TABLE "otp_challenges" DROP COLUMN "phone_number",
ADD COLUMN     "channel" "OtpChannel" NOT NULL DEFAULT 'PHONE',
ADD COLUMN     "identifier" TEXT NOT NULL;

-- CreateIndex
CREATE INDEX "otp_challenges_identifier_channel_idx" ON "otp_challenges"("identifier", "channel");
