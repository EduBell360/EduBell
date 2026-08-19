-- AlterEnum
ALTER TYPE "NotificationChannel" ADD VALUE 'EMAIL';

-- AlterTable
ALTER TABLE "accounts" ADD COLUMN     "email" TEXT;
