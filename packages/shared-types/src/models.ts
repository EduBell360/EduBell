import {
  AccountStatus,
  FamilyRelation,
  ChildStatus,
  FamilyItemCategory,
  FamilyItemReviewStatus,
  NotificationChannel,
  NotificationJobStatus,
  ReviewQuestionStatus,
  ReviewQuestionType,
  UploadStatus,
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
  relation: FamilyRelation | null;
  email: string;
  status: AccountStatus;
  createdAt: string;
}

export interface FamilyAdult {
  id: string;
  displayName: string | null;
  relation: FamilyRelation | null;
  isYou: boolean;
  /// Started the family, and can invite and remove the others.
  isOwner: boolean;
}

export interface Family {
  adults: FamilyAdult[];
  /// Waiting for an answer. Empty unless you are the owner.
  invites: { id: string; email: string; expiresAt: string }[];
}

/// An invitation sent to the signed-in adult's email.
export interface FamilyInvitation {
  id: string;
  invitedBy: string | null;
  needsCode: boolean;
  /// This account has data of its own, so joining merges it into the family.
  needsMerge: boolean;
  blockedReason: string | null;
}

export interface MergeSide {
  children: string[];
  events: number;
  documents: number;
}

/// Shown before an account with data of its own joins a family.
export interface MergeSummary {
  invitedBy: string | null;
  yours: MergeSide;
  theirs: MergeSide;
  /// Yours, each with the same first name and date of birth as one of theirs.
  sameChildren: { id: string; name: string; dateOfBirth: string }[];
  readingDocuments: boolean;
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

/// Mirrors apps/api/src/family-items/dto/family-item-response.dto.ts
/// exactly (brief §5 stage 7, §7, §11) — the Document Engine replacement
/// for the old AcademicEvent. `childId` is legitimately `null` on a
/// CONFIRMED item (D18: empty audience = whole family), unlike the old
/// model where a null childId meant "unresolved, never ACTIVE".
export interface FamilyItem {
  id: string;
  uploadId: string | null;
  childId: string | null;
  itemType: "event" | "deadline" | "requirement" | "parent_action" | "holiday";
  /// Additive fine-grained category on top of itemType — see
  /// FamilyItemCategory's own doc comment.
  category: FamilyItemCategory | null;
  title: string;
  titleEn: string | null;
  schoolSectionLabel: string | null;
  grades: string[];
  sections: string[];
  dateStart: string | null;
  dateEnd: string | null;
  time: string | null;
  location: string | null;
  requirements: string[];
  parentAction: string | null;
  details: string | null;
  sourceQuote: string;
  confidence: number;
  possiblyCutOff: boolean;
  reviewStatus: FamilyItemReviewStatus;
  rejectionReason: string | null;
  possibleDuplicateOfId: string | null;
  mergedIntoId: string | null;
  hasOpenQuestions: boolean;
  /// Brief §9: true when copied from a cross-family canonical item (D10).
  isSharedFromCanonical: boolean;
  createdAt: string;
}

/// Mirrors apps/api/src/family-items/dto/review-question-response.dto.ts
/// exactly (brief §16/D26) — one open question blocking a FamilyItem's
/// confirm (hasOpenQuestions on the item above), never settable by the
/// client directly.
export interface ReviewQuestion {
  id: string;
  familyItemId: string;
  questionType: ReviewQuestionType;
  status: ReviewQuestionStatus;
  nudgedAt: string | null;
  createdAt: string;
}

/// Mirrors apps/api/src/uploads/dto/upload-response.dto.ts exactly (brief
/// §5 stages 2-3) — the Document Engine replacement for the old
/// AcademicDocument. No accountId/mimeType/sizeBytes/storage keys, since
/// those are either implicit or internal (spec §51).
export interface Upload {
  id: string;
  status: UploadStatus;
  groupId: string;
  rejectionReason: string | null;
  /// Re-exposed from the Upload row (already stored, just not previously
  /// returned — see Business Rule 14's "no raw entities" doc comment on
  /// UploadResponseDto for why this was omitted initially) so mobile's
  /// status/uploaded/inbox screens can show which file an upload was.
  originalFilename: string | null;
  createdAt: string;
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

/// Mirrors apps/api/src/admin/uploads/dto/admin-upload.dto.ts's
/// AdminUploadSummaryDto exactly (Document Engine rename from the old
/// AdminDocumentSummary — brief §2/§17 removal of the old Document/Event
/// pipeline).
export interface AdminUploadSummary {
  id: string;
  accountId: string;
  originalFilename: string | null;
  mimeType: string | null;
  status: UploadStatus;
  rejectionReason: string | null;
  pageCount: number | null;
  createdAt: string;
}

/// Mirrors AdminExtractionRunDto exactly — replaces the old per-stage
/// AdminProcessingJob funnel (SCAN/OCR/AI_EXTRACT/BUSINESS_RULES), which has
/// no equivalent in the Document Engine pipeline: one Claude call (plus,
/// rarely, one Sonnet escalation) per upload, not a multi-stage job queue.
export interface AdminExtractionRun {
  id: string;
  model: string;
  promptVersion: string;
  escalated: boolean;
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  latencyMs: number;
  createdAt: string;
}

/// Mirrors AdminFamilyItemLinkDto exactly — replaces the old AdminEventLink;
/// a lightweight cross-reference to a FamilyItem whose uploadId points at a
/// given upload.
export interface AdminFamilyItemLink {
  id: string;
  title: string;
  reviewStatus: FamilyItemReviewStatus;
}

/// Mirrors AdminUploadDetailDto exactly — nests every extraction-run row
/// plus every linked family item for the upload.
export interface AdminUploadDetail extends AdminUploadSummary {
  extractionRuns: AdminExtractionRun[];
  linkedFamilyItems: AdminFamilyItemLink[];
}

/// Mirrors AdminSignedUrlDto exactly — only ever returned by the audited
/// GET /admin/uploads/:uploadId/original route.
export interface AdminSignedUrl {
  url: string;
  expiresInSeconds: number;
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
/// payloadSnapshot now carries `{title, familyItemId}`); weekly-summary
/// jobs (`{text, itemCount}`) have no single item title to extract, so it's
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
/// ItemsByGradeEntryDto/ItemsByGradeMetricsDto exactly (Phase 4, Module 7 —
/// renamed from EventsByGrade* when the old Event model was removed, brief
/// §2/§17). `grade` is `null` for children with no grade recorded yet.
export interface ItemsByGradeEntry {
  grade: string | null;
  itemCount: number;
}

export interface ItemsByGradeMetrics {
  grades: ItemsByGradeEntry[];
  generatedAt: string;
}

/// Mirrors UsagePerUserMetricsDto exactly — aggregate-only (spec §44-45),
/// never a per-account list (that's Module 2's job). Medians are
/// intentionally omitted this pass, see the backing DTO's doc comment.
export interface UsagePerUserMetrics {
  avgUploadsPerAccount: number;
  avgItemsPerAccount: number;
  accountCount: number;
  generatedAt: string;
}

/// Mirrors apps/api/src/analytics/dto/aggregate-metrics.dto.ts's
/// ExtractionQualitySnapshotDto exactly (Document Engine replacement for
/// the old AI Quality module's per-stage job funnel — brief §14's
/// escalation-rate/edit-rate observability targets).
export interface ExtractionQualitySnapshot {
  totalRuns: number;
  escalatedRuns: number;
  escalationRate: number;
  reviewedItemsCount: number;
  editedOrRejectedItemsCount: number;
  editRate: number;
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
