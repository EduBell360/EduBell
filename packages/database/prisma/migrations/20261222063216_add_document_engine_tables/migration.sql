-- CreateEnum
CREATE TYPE "UploadStatus" AS ENUM ('QUEUED', 'SCANNING', 'REJECTED', 'READY_FOR_PROCESSING', 'PROCESSING', 'REVIEW_REQUIRED', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "FamilyItemReviewStatus" AS ENUM ('PENDING_REVIEW', 'CONFIRMED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ReviewQuestionType" AS ENUM ('CHILD', 'DATE', 'SECTION_LABEL');

-- CreateEnum
CREATE TYPE "ReviewQuestionStatus" AS ENUM ('OPEN', 'ANSWERED');

-- CreateEnum
CREATE TYPE "LanguageStatus" AS ENUM ('ENABLED', 'BETA', 'BLOCKED');

-- AlterTable
ALTER TABLE "children" ADD COLUMN     "section" TEXT;

-- CreateTable
CREATE TABLE "uploads" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "original_filename" TEXT,
    "mime_type" TEXT,
    "size_bytes" BIGINT,
    "content_hash" TEXT NOT NULL,
    "raw_text" TEXT,
    "storage_key_quarantine" TEXT,
    "storage_key_processing" TEXT,
    "page_count" INTEGER,
    "status" "UploadStatus" NOT NULL DEFAULT 'QUEUED',
    "rejection_reason" TEXT,
    "group_id" UUID NOT NULL,
    "child_id_hint" UUID,
    "canonical_document_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "uploads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "canonical_documents" (
    "id" UUID NOT NULL,
    "school_id" UUID,
    "content_hash" TEXT NOT NULL,
    "perceptual_hash" TEXT,
    "text_fingerprint" TEXT,
    "transcript" TEXT NOT NULL,
    "doc_type" TEXT NOT NULL,
    "audience_scope" TEXT NOT NULL,
    "doc_confidence" DECIMAL(4,3) NOT NULL,
    "possibly_cut_off" BOOLEAN NOT NULL DEFAULT false,
    "eligible_for_reuse" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "canonical_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "extraction_runs" (
    "id" UUID NOT NULL,
    "upload_id" UUID,
    "canonical_document_id" UUID,
    "model" TEXT NOT NULL,
    "prompt_version" TEXT NOT NULL,
    "input_tokens" INTEGER NOT NULL,
    "output_tokens" INTEGER NOT NULL,
    "cached_tokens" INTEGER NOT NULL DEFAULT 0,
    "latency_ms" INTEGER NOT NULL,
    "escalated" BOOLEAN NOT NULL DEFAULT false,
    "result_json" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "extraction_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "canonical_items" (
    "id" UUID NOT NULL,
    "canonical_document_id" UUID NOT NULL,
    "item_type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "title_en" TEXT,
    "school_section_label" TEXT,
    "grades" TEXT[],
    "sections" TEXT[],
    "date_start" DATE,
    "date_end" DATE,
    "time" TEXT,
    "requirements" TEXT[],
    "parent_action" TEXT,
    "details" TEXT,
    "source_quote" TEXT NOT NULL,
    "confidence" DECIMAL(4,3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "canonical_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "family_items" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "upload_id" UUID,
    "canonical_item_id" UUID,
    "child_id" UUID,
    "item_type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "title_en" TEXT,
    "school_section_label" TEXT,
    "grades" TEXT[],
    "sections" TEXT[],
    "date_start" DATE,
    "date_end" DATE,
    "time" TEXT,
    "requirements" TEXT[],
    "parent_action" TEXT,
    "details" TEXT,
    "source_quote" TEXT NOT NULL,
    "confidence" DECIMAL(4,3) NOT NULL,
    "possibly_cut_off" BOOLEAN NOT NULL DEFAULT false,
    "review_status" "FamilyItemReviewStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
    "rejection_reason" TEXT,
    "possible_duplicate_of_id" UUID,
    "merged_into_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "family_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "school_section_map" (
    "id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "label" TEXT NOT NULL,
    "resolved_grades" TEXT[],
    "resolved_sections" TEXT[],
    "matching_answer_count" INTEGER NOT NULL DEFAULT 0,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "school_section_map_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "language_registry" (
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "status" "LanguageStatus" NOT NULL DEFAULT 'BLOCKED',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "language_registry_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "prompt_versions" (
    "version" TEXT NOT NULL,
    "system_prompt" TEXT NOT NULL,
    "schema_json" JSONB NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "prompt_versions_pkey" PRIMARY KEY ("version")
);

-- CreateTable
CREATE TABLE "review_feedback" (
    "id" UUID NOT NULL,
    "family_item_id" UUID NOT NULL,
    "field_name" TEXT NOT NULL,
    "old_value" TEXT,
    "new_value" TEXT,
    "prompt_version" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "review_feedback_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "review_questions" (
    "id" UUID NOT NULL,
    "family_item_id" UUID NOT NULL,
    "question_type" "ReviewQuestionType" NOT NULL,
    "status" "ReviewQuestionStatus" NOT NULL DEFAULT 'OPEN',
    "answer" JSONB,
    "nudged_at" TIMESTAMP(3),
    "answered_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "review_questions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "uploads_account_id_idx" ON "uploads"("account_id");

-- CreateIndex
CREATE INDEX "uploads_status_idx" ON "uploads"("status");

-- CreateIndex
CREATE INDEX "uploads_group_id_idx" ON "uploads"("group_id");

-- CreateIndex
CREATE UNIQUE INDEX "uploads_account_id_content_hash_key" ON "uploads"("account_id", "content_hash");

-- CreateIndex
CREATE INDEX "canonical_documents_school_id_idx" ON "canonical_documents"("school_id");

-- CreateIndex
CREATE INDEX "canonical_documents_content_hash_idx" ON "canonical_documents"("content_hash");

-- CreateIndex
CREATE INDEX "canonical_documents_perceptual_hash_idx" ON "canonical_documents"("perceptual_hash");

-- CreateIndex
CREATE INDEX "canonical_documents_text_fingerprint_idx" ON "canonical_documents"("text_fingerprint");

-- CreateIndex
CREATE INDEX "extraction_runs_upload_id_idx" ON "extraction_runs"("upload_id");

-- CreateIndex
CREATE INDEX "extraction_runs_canonical_document_id_idx" ON "extraction_runs"("canonical_document_id");

-- CreateIndex
CREATE INDEX "canonical_items_canonical_document_id_idx" ON "canonical_items"("canonical_document_id");

-- CreateIndex
CREATE INDEX "family_items_account_id_idx" ON "family_items"("account_id");

-- CreateIndex
CREATE INDEX "family_items_upload_id_idx" ON "family_items"("upload_id");

-- CreateIndex
CREATE INDEX "family_items_child_id_idx" ON "family_items"("child_id");

-- CreateIndex
CREATE INDEX "family_items_review_status_idx" ON "family_items"("review_status");

-- CreateIndex
CREATE INDEX "family_items_date_start_idx" ON "family_items"("date_start");

-- CreateIndex
CREATE UNIQUE INDEX "school_section_map_school_id_label_key" ON "school_section_map"("school_id", "label");

-- CreateIndex
CREATE INDEX "review_feedback_family_item_id_idx" ON "review_feedback"("family_item_id");

-- CreateIndex
CREATE INDEX "review_questions_family_item_id_idx" ON "review_questions"("family_item_id");

-- CreateIndex
CREATE INDEX "review_questions_status_idx" ON "review_questions"("status");

-- AddForeignKey
ALTER TABLE "uploads" ADD CONSTRAINT "uploads_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "uploads" ADD CONSTRAINT "uploads_child_id_hint_fkey" FOREIGN KEY ("child_id_hint") REFERENCES "children"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "uploads" ADD CONSTRAINT "uploads_canonical_document_id_fkey" FOREIGN KEY ("canonical_document_id") REFERENCES "canonical_documents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "canonical_documents" ADD CONSTRAINT "canonical_documents_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "extraction_runs" ADD CONSTRAINT "extraction_runs_upload_id_fkey" FOREIGN KEY ("upload_id") REFERENCES "uploads"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "extraction_runs" ADD CONSTRAINT "extraction_runs_canonical_document_id_fkey" FOREIGN KEY ("canonical_document_id") REFERENCES "canonical_documents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "canonical_items" ADD CONSTRAINT "canonical_items_canonical_document_id_fkey" FOREIGN KEY ("canonical_document_id") REFERENCES "canonical_documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_items" ADD CONSTRAINT "family_items_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_items" ADD CONSTRAINT "family_items_upload_id_fkey" FOREIGN KEY ("upload_id") REFERENCES "uploads"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_items" ADD CONSTRAINT "family_items_canonical_item_id_fkey" FOREIGN KEY ("canonical_item_id") REFERENCES "canonical_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_items" ADD CONSTRAINT "family_items_child_id_fkey" FOREIGN KEY ("child_id") REFERENCES "children"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "family_items" ADD CONSTRAINT "family_items_possible_duplicate_of_id_fkey" FOREIGN KEY ("possible_duplicate_of_id") REFERENCES "family_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "school_section_map" ADD CONSTRAINT "school_section_map_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "schools"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_feedback" ADD CONSTRAINT "review_feedback_family_item_id_fkey" FOREIGN KEY ("family_item_id") REFERENCES "family_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_questions" ADD CONSTRAINT "review_questions_family_item_id_fkey" FOREIGN KEY ("family_item_id") REFERENCES "family_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;
