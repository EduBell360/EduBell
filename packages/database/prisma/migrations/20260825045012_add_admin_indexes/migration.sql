-- CreateIndex
CREATE INDEX "accounts_status_idx" ON "accounts"("status");

-- CreateIndex
CREATE INDEX "accounts_created_at_idx" ON "accounts"("created_at");

-- CreateIndex
CREATE INDEX "audit_logs_actor_type_created_at_idx" ON "audit_logs"("actor_type", "created_at");

-- CreateIndex
CREATE INDEX "audit_logs_action_idx" ON "audit_logs"("action");

-- CreateIndex
CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs"("created_at");

-- CreateIndex
CREATE INDEX "children_grade_idx" ON "children"("grade");

-- CreateIndex
CREATE INDEX "children_status_idx" ON "children"("status");

-- CreateIndex
CREATE INDEX "document_processing_jobs_stage_status_idx" ON "document_processing_jobs"("stage", "status");

-- CreateIndex
CREATE INDEX "documents_created_at_idx" ON "documents"("created_at");

-- CreateIndex
CREATE INDEX "events_confidence_outcome_idx" ON "events"("confidence_outcome");

-- CreateIndex
CREATE INDEX "events_status_idx" ON "events"("status");

-- CreateIndex
CREATE INDEX "events_created_by_updated_by_idx" ON "events"("created_by", "updated_by");

-- CreateIndex
CREATE INDEX "notification_jobs_status_idx" ON "notification_jobs"("status");

-- CreateIndex
CREATE INDEX "notification_jobs_channel_idx" ON "notification_jobs"("channel");
