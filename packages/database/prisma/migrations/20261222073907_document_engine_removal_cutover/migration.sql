-- DropForeignKey
ALTER TABLE "document_processing_jobs" DROP CONSTRAINT "document_processing_jobs_document_id_fkey";

-- DropForeignKey
ALTER TABLE "documents" DROP CONSTRAINT "documents_account_id_fkey";

-- DropForeignKey
ALTER TABLE "event_change_history" DROP CONSTRAINT "event_change_history_event_id_fkey";

-- DropForeignKey
ALTER TABLE "events" DROP CONSTRAINT "events_account_id_fkey";

-- DropForeignKey
ALTER TABLE "events" DROP CONSTRAINT "events_child_id_fkey";

-- DropForeignKey
ALTER TABLE "events" DROP CONSTRAINT "events_source_document_id_fkey";

-- DropForeignKey
ALTER TABLE "notification_jobs" DROP CONSTRAINT "notification_jobs_related_event_id_fkey";

-- DropIndex
DROP INDEX "notification_preferences_account_id_channel_event_type_key";

-- AlterTable
ALTER TABLE "notification_jobs" DROP COLUMN "related_event_id",
ADD COLUMN     "related_family_item_id" UUID;

-- AlterTable
ALTER TABLE "notification_preferences" DROP COLUMN "event_type";

-- DropTable
DROP TABLE "document_processing_jobs";

-- DropTable
DROP TABLE "documents";

-- DropTable
DROP TABLE "event_change_history";

-- DropTable
DROP TABLE "events";

-- DropEnum
DROP TYPE "ChangeType";

-- DropEnum
DROP TYPE "ConfidenceOutcome";

-- DropEnum
DROP TYPE "CreatedByType";

-- DropEnum
DROP TYPE "DocumentStatus";

-- DropEnum
DROP TYPE "EventStatus";

-- DropEnum
DROP TYPE "EventType";

-- DropEnum
DROP TYPE "InputSourceType";

-- DropEnum
DROP TYPE "OriginType";

-- DropEnum
DROP TYPE "ProcessingMethodType";

-- CreateIndex
CREATE UNIQUE INDEX "notification_preferences_account_id_channel_key" ON "notification_preferences"("account_id", "channel");

-- AddForeignKey
ALTER TABLE "notification_jobs" ADD CONSTRAINT "notification_jobs_related_family_item_id_fkey" FOREIGN KEY ("related_family_item_id") REFERENCES "family_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

