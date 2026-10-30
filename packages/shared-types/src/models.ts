import {
  AccountStatus,
  ChildStatus,
  ConfidenceOutcome,
  CreatedByType,
  DocumentStatus,
  EventStatus,
  EventType,
  InputSourceType,
  NotificationChannel,
  NotificationJobStatus,
  OriginType,
  ProcessingMethodType,
} from "./enums";

/// API-facing shapes (DTO-level, not Prisma entities — see Decision D2).
/// These are intentionally hand-authored rather than generated in Part 1;
/// mirrors apps/api/src/parents/dto/parent-profile.dto.ts exactly (Part 6)
/// so mobile has no reason to drift from what GET/PATCH /parents/me
/// actually returns.

export interface Account {
  id: string;
  phoneNumber: string;
  displayName: string | null;
  email: string;
  status: AccountStatus;
  createdAt: string;
}

export interface Child {
  id: string;
  accountId: string;
  firstName: string;
  lastName: string | null;
  dateOfBirth: string | null;
  grade: string | null;
  schoolId: string | null;
  schoolName: string | null;
  status: ChildStatus;
  createdAt: string;
  updatedAt: string;
}

export interface School {
  id: string;
  name: string;
  address: string | null;
  city: string | null;
  state: string | null;
  board: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AcademicEvent {
  id: string;
  // Null when an AI-extracted event couldn't be confidently matched to one
  // child (2+ children on the account, no name/grade clue) — the parent
  // assigns it on the Review Extracted Events screen. A manually-created
  // event always has a real childId.
  childId: string | null;
  title: string;
  eventType: EventType;
  startDateTime: string | null;
  endDateTime: string | null;
  deadline: string | null;
  description: string | null;
  location: string | null;
  sourceDocumentId: string | null;
  sourcePageNumber: number | null;
  extractionConfidence: number | null;
  confidenceOutcome: ConfidenceOutcome | null;
  createdBy: CreatedByType;
  inputSource: InputSourceType;
  origin: OriginType;
  processingMethod: ProcessingMethodType;
  status: EventStatus;
  createdAt: string;
  updatedAt: string;
}

export interface EventChangeHistoryEntry {
  id: string;
  eventId: string;
  changedBy: CreatedByType;
  changeType: string;
  fieldName: string | null;
  oldValue: string | null;
  newValue: string | null;
  changedAt: string;
}

/// Mirrors apps/api/src/documents/dto/document-response.dto.ts exactly
/// (Part 15) — no accountId/mimeType/sizeBytes/storage keys, since those
/// are either implicit (every document the client sees is its own) or
/// internal (spec §51).
export interface AcademicDocument {
  id: string;
  originalFilename: string;
  status: DocumentStatus;
  rejectionReason: string | null;
  createdAt: string;
  pendingReviewCount: number;
  activeEventsCount: number;
}

/// Mirrors apps/api/src/preferences/dto/preferences-response.dto.ts exactly
/// (Part 25) — deliberately just two booleans for the MVP UI even though
/// the underlying NotificationPreference table supports per-category rows.
export interface NotificationPreferences {
  pushEnabled: boolean;
  whatsappWeeklySummaryOptIn: boolean;
}

/// Mirrors apps/api/src/consent/dto/consent-record-response.dto.ts exactly
/// (Part 28). `consentType`/`version`/`purpose` are deliberately opaque
/// strings, not an enum — see the DTO's own comment.
export interface ConsentRecord {
  id: string;
  consentType: string;
  version: string;
  purpose: string;
  status: "GRANTED" | "WITHDRAWN";
  grantedAt: string;
  withdrawnAt: string | null;
}

/// Generic paginated-list shape returned by every admin console list
/// endpoint (apps/api/src/admin/dto/pagination.dto.ts's `Paginated<T>` and
/// `PaginatedDto` mixin).
export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

/// Mirrors apps/api/src/admin/users/dto/admin-account.dto.ts's
/// AdminAccountSummaryDto exactly (Phase 1, Module 2) — masked phone/email
/// only; see AdminAccountPii for the one, explicitly audited, unmasked shape.
export interface AdminAccountSummary {
  id: string;
  maskedPhone: string;
  maskedEmail: string;
  displayName: string | null;
  status: AccountStatus;
  childCount: number;
  createdAt: string;
}

/// Mirrors AdminAccountDetailDto exactly — adds the denormalized
/// current-suspension cache (statusReason/statusUpdatedAt).
export interface AdminAccountDetail extends AdminAccountSummary {
  statusReason: string | null;
  statusUpdatedAt: string | null;
}

/// Mirrors AdminAccountPiiDto exactly — only ever returned by the audited
/// GET /admin/users/:accountId/pii route.
export interface AdminAccountPii {
  phoneNumber: string;
  email: string;
  displayName: string | null;
}

/// Mirrors AdminChildSummaryDto exactly — dateOfBirth intentionally omitted
/// (deferred, per the Phase 1 plan, not a new endpoint added here).
export interface AdminChildSummary {
  id: string;
  firstName: string;
  lastName: string | null;
  grade: string | null;
  status: ChildStatus;
}

/// Mirrors apps/api/src/admin/audit/dto/admin-audit-log-entry.dto.ts's
/// AdminAuditLogEntryDto exactly (Phase 1, Module 9).
export interface AdminAuditLogEntry {
  id: string;
  actorType: string;
  actorId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

/// Mirrors AdminDirectoryEntryDto exactly — email + cosmetic role label
/// only, no permissions payload (there is no real RBAC).
export interface AdminDirectoryEntry {
  email: string;
  role: string;
}

/// Mirrors apps/api/src/admin/events/dto/admin-event.dto.ts's
/// AdminEventSummaryDto exactly (Phase 2, Module 3) — no child name/PII,
/// just `childId`; a name lookup is Users & Children's job.
export interface AdminEventSummary {
  id: string;
  title: string;
  eventType: EventType;
  startDateTime: string | null;
  endDateTime: string | null;
  deadline: string | null;
  childId: string | null;
  status: EventStatus;
  confidenceOutcome: ConfidenceOutcome | null;
  createdAt: string;
}

/// Mirrors AdminEventDetailDto exactly — adds the provenance quartet,
/// extraction confidence/reasons, a minimal sourceDocument projection, the
/// derived isParentCorrected flag (computed server-side, never stored), and
/// the full change history nested in one response (reuses the
/// already-existing EventChangeHistoryEntry type, per the plan).
export interface AdminEventDetail extends AdminEventSummary {
  createdBy: CreatedByType;
  inputSource: InputSourceType;
  origin: OriginType;
  processingMethod: ProcessingMethodType;
  updatedBy: CreatedByType;
  extractionConfidence: number | null;
  confidenceReasons: string[] | null;
  sourceDocumentId: string | null;
  sourceDocument: { id: string; status: string } | null;
  isParentCorrected: boolean;
  changeHistory: EventChangeHistoryEntry[];
}

/// Mirrors apps/api/src/admin/documents/dto/admin-document.dto.ts's
/// AdminDocumentSummaryDto exactly (Phase 2, Module 4).
export interface AdminDocumentSummary {
  id: string;
  accountId: string;
  originalFilename: string;
  mimeType: string;
  status: DocumentStatus;
  rejectionReason: string | null;
  pageCount: number | null;
  createdAt: string;
}

/// Mirrors AdminProcessingJobDto exactly — one row per DocumentProcessingJob
/// stage attempt (SCAN, OCR, AI_EXTRACT, CHILD_MATCH, BUSINESS_RULES — see
/// Module 5's pipeline change) for the document this row belongs to.
export interface AdminProcessingJob {
  id: string;
  stage: string;
  attemptCount: number;
  status: string;
  errorMessage: string | null;
  ocrConfidence: number | null;
  aiModel: string | null;
  aiPromptVersion: string | null;
  aiSchemaVersion: string | null;
  startedAt: string | null;
  completedAt: string | null;
}

/// Mirrors AdminEventLinkDto exactly — a lightweight cross-reference to an
/// Event whose sourceDocumentId points at a given document, not a duplicate
/// of AdminEventSummary.
export interface AdminEventLink {
  id: string;
  title: string;
  confidenceOutcome: ConfidenceOutcome | null;
}

/// Mirrors AdminDocumentDetailDto exactly — nests every processing-job row
/// plus every linked event for the document.
export interface AdminDocumentDetail extends AdminDocumentSummary {
  processingJobs: AdminProcessingJob[];
  linkedEvents: AdminEventLink[];
}

/// Mirrors AdminSignedUrlDto exactly — only ever returned by the audited
/// GET /admin/documents/:documentId/original route.
export interface AdminSignedUrl {
  url: string;
  expiresInSeconds: number;
}

/// Mirrors apps/api/src/admin/ai-quality/dto/ai-quality.dto.ts's
/// AiQualityStageFunnelEntryDto/AiQualityFunnelDto exactly (Phase 3,
/// Module 5). One row per pipeline stage, always in the fixed order
/// SCAN -> OCR -> AI_EXTRACT -> CHILD_MATCH -> BUSINESS_RULES, zero-filled
/// when a stage has no rows in the queried window.
export interface AiQualityStageFunnelEntry {
  stage: string;
  completed: number;
  failed: number;
  skipped: number;
  total: number;
}

export interface AiQualityFunnel {
  stages: AiQualityStageFunnelEntry[];
  generatedAt: string;
}

/// Mirrors ConfidenceBucketDto exactly. Boundaries are `[min, max)` for
/// every bucket except the last, which is `[min, max]` (closed) so a
/// perfect 1.0 confidence score lands somewhere rather than falling
/// through every bucket.
export interface ConfidenceBucket {
  label: string;
  min: number;
  max: number;
  count: number;
}

/// Mirrors AiQualityConfidenceDistributionDto exactly. `totalEvents` is the
/// count of events actually bucketed (non-null extractionConfidence only),
/// not every Event row in the window.
export interface AiQualityConfidenceDistribution {
  buckets: ConfidenceBucket[];
  totalEvents: number;
}

/// Mirrors ParentCorrectionExampleDto exactly — one parent-edited field on
/// one AI-created event, shaped for direct display. confidenceOutcome
/// changes are never included (that field moves via /events/:id/confirm,
/// not a parent "correcting" the AI's extracted content).
export interface ParentCorrectionExample {
  eventId: string;
  eventTitle: string;
  fieldName: string;
  oldValue: string | null;
  newValue: string | null;
  changedAt: string;
}

/// Mirrors AiQualityCorrectionRateDto exactly. `rate` is
/// `numerator/denominator`, or 0 when denominator is 0 (never NaN/Infinity).
export interface AiQualityCorrectionRate {
  numerator: number;
  denominator: number;
  rate: number;
  examples: ParentCorrectionExample[];
}

/// Mirrors AiQualityStageFailureRateDto/AiQualityFailureRateDto exactly.
/// `failureRate` is `failed/total`, or 0 when total is 0.
export interface AiQualityStageFailureRate {
  stage: string;
  failed: number;
  total: number;
  failureRate: number;
}

export interface AiQualityFailureRate {
  stages: AiQualityStageFailureRate[];
}

/// Mirrors apps/api/src/admin/notifications/dto/admin-notifications.dto.ts's
/// AdminNotificationChannelMetricsDto/AdminNotificationMetricsDto exactly
/// (Phase 4, Module 6). `byStatus` is keyed by NotificationJobStatus but not
/// zero-filled per status (unlike AI Quality's fixed stage list) — a status
/// with 0 jobs for a given channel simply doesn't appear in that channel's
/// map. Known, accepted gap: no field on NotificationJob distinguishes a
/// WhatsApp weekly-summary job from any other WhatsApp job, so the WHATSAPP
/// entry here is only a de-facto weekly-summary breakdown (every WhatsApp
/// send today happens to be a weekly summary) rather than a queryable
/// guarantee — see the backing DTO's doc comment.
export interface AdminNotificationChannelMetrics {
  channel: NotificationChannel;
  byStatus: Record<string, number>;
  total: number;
}

export interface AdminNotificationMetrics {
  channels: AdminNotificationChannelMetrics[];
  generatedAt: string;
}

/// Mirrors AdminNotificationPayloadSummaryDto exactly — derived from
/// NotificationJob.payloadSnapshot without ever exposing that raw JSON
/// blob. `eventTitle` is only present for push-reminder jobs (whose
/// payloadSnapshot carries `{title, eventId}`); weekly-summary jobs
/// (`{text, eventCount}`) have no single event title to extract, so it's
/// omitted rather than guessed at.
export interface AdminNotificationPayloadSummary {
  eventTitle?: string;
  scheduledFor: string;
}

/// Mirrors AdminNotificationJobSummaryDto exactly — never the raw
/// payloadSnapshot, only the derived payloadSummary above.
export interface AdminNotificationJobSummary {
  id: string;
  accountId: string;
  channel: NotificationChannel;
  status: NotificationJobStatus;
  scheduledFor: string;
  sentAt: string | null;
  errorMessage: string | null;
  payloadSummary: AdminNotificationPayloadSummary;
}

/// Mirrors AdminNotificationPreferenceBreakdownDto/
/// AdminNotificationPreferenceAggregateDto exactly — aggregate-only (spec
/// §44-45), never a per-account list. `eventType` is `null` for the
/// channel-level "all event types" preference row.
export interface AdminNotificationPreferenceBreakdown {
  channel: NotificationChannel;
  eventType: string | null;
  enabledCount: number;
  disabledCount: number;
}

export interface AdminNotificationPreferenceAggregate {
  breakdown: AdminNotificationPreferenceBreakdown[];
  weeklySummaryOptIn: { optedIn: number; optedOut: number };
}

/// Mirrors apps/api/src/analytics/dto/aggregate-metrics.dto.ts's
/// EventsByGradeEntryDto/EventsByGradeMetricsDto exactly (Phase 4,
/// Module 7). `grade` is `null` for children with no grade recorded yet.
export interface EventsByGradeEntry {
  grade: string | null;
  eventCount: number;
}

export interface EventsByGradeMetrics {
  grades: EventsByGradeEntry[];
  generatedAt: string;
}

/// Mirrors UsagePerUserMetricsDto exactly — aggregate-only (spec §44-45),
/// never a per-account list (that's Module 2's job). Medians are
/// intentionally omitted this pass, see the backing DTO's doc comment.
export interface UsagePerUserMetrics {
  avgDocumentsPerAccount: number;
  avgEventsPerAccount: number;
  accountCount: number;
  generatedAt: string;
}

/// Mirrors AdminSystemConfigEntryDto exactly (Phase 6, Module 10 —
/// explicitly lowest priority, kept lightweight). `value` is arbitrary JSON
/// — SystemConfig has no fixed shape across keys — same convention as this
/// file's other free-form JSON fields (e.g. AdminNotificationJobSummary's
/// underlying payloadSnapshot is never exposed raw, but where a raw JSON
/// column IS exposed, as here, it's typed `unknown` rather than guessed at).
export interface AdminSystemConfigEntry {
  key: string;
  value: unknown;
  description: string | null;
  updatedBy: string | null;
  updatedAt: string;
}
