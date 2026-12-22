// Enums mirrored from packages/database/prisma/schema.prisma (Part 2 fleshes out the DB
// side; these are the TypeScript-facing contracts consumed by api, api-client, and mobile).

export enum NotificationChannel {
  PUSH = "PUSH",
  WHATSAPP = "WHATSAPP",
  EMAIL = "EMAIL",
}

export enum ChildStatus {
  ACTIVE = "ACTIVE",
  ARCHIVED = "ARCHIVED",
}

export enum AccountStatus {
  ACTIVE = "ACTIVE",
  SUSPENDED = "SUSPENDED",
  DELETED = "DELETED",
}

/// Dual-OTP login — both a phone code and an email code must verify before
/// a session is issued. See OtpChallengeService.
export enum OtpChannel {
  PHONE = "PHONE",
  EMAIL = "EMAIL",
}

export enum NotificationJobStatus {
  SCHEDULED = "SCHEDULED",
  SENT = "SENT",
  FAILED = "FAILED",
  SKIPPED = "SKIPPED",
}

export enum ConsentStatus {
  GRANTED = "GRANTED",
  WITHDRAWN = "WITHDRAWN",
}

// ── Document Engine (brief §12) ────────────────────────────────────────

export enum UploadStatus {
  QUEUED = "QUEUED",
  SCANNING = "SCANNING",
  REJECTED = "REJECTED",
  READY_FOR_PROCESSING = "READY_FOR_PROCESSING",
  PROCESSING = "PROCESSING",
  REVIEW_REQUIRED = "REVIEW_REQUIRED",
  COMPLETED = "COMPLETED",
  FAILED = "FAILED",
}

export enum FamilyItemReviewStatus {
  PENDING_REVIEW = "PENDING_REVIEW",
  CONFIRMED = "CONFIRMED",
  REJECTED = "REJECTED",
}

export enum ReviewQuestionType {
  CHILD = "CHILD",
  DATE = "DATE",
  SECTION_LABEL = "SECTION_LABEL",
}

export enum ReviewQuestionStatus {
  OPEN = "OPEN",
  ANSWERED = "ANSWERED",
}

export enum LanguageStatus {
  ENABLED = "ENABLED",
  BETA = "BETA",
  BLOCKED = "BLOCKED",
}
