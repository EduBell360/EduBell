// Enums mirrored from packages/database/prisma/schema.prisma (Part 2 fleshes out the DB
// side; these are the TypeScript-facing contracts consumed by api, api-client, and mobile).

export enum EventType {
  EXAM = "EXAM",
  OLYMPIAD = "OLYMPIAD",
  COMPETITIVE_EXAM = "COMPETITIVE_EXAM",
  ASSIGNMENT = "ASSIGNMENT",
  HOMEWORK = "HOMEWORK",
  PROJECT = "PROJECT",
  COMPETITION = "COMPETITION",
  PTM = "PTM",
  SCHOOL_EVENT = "SCHOOL_EVENT",
  SPORTS = "SPORTS",
  FIELD_TRIP = "FIELD_TRIP",
  DEADLINE = "DEADLINE",
  HOLIDAY = "HOLIDAY",
  STUDY_ACTIVITY = "STUDY_ACTIVITY",
  OTHER_ACADEMIC = "OTHER_ACADEMIC",
}

/// The subset of EventType a parent may pick from in the "Add Academic Event" flow.
export const MANUAL_EVENT_CATEGORIES: EventType[] = [
  EventType.EXAM,
  EventType.OLYMPIAD,
  EventType.COMPETITIVE_EXAM,
  EventType.SCHOOL_EVENT,
  EventType.ASSIGNMENT,
  EventType.PROJECT,
  EventType.STUDY_ACTIVITY,
  EventType.DEADLINE,
  EventType.OTHER_ACADEMIC,
];

export enum CreatedByType {
  SYSTEM = "SYSTEM",
  PARENT = "PARENT",
}

export enum InputSourceType {
  DOCUMENT_UPLOAD = "DOCUMENT_UPLOAD",
  MANUAL_ENTRY = "MANUAL_ENTRY",
  PASTED_TEXT = "PASTED_TEXT",
}

export enum OriginType {
  SCHOOL = "SCHOOL",
  EXTERNAL_ACADEMIC = "EXTERNAL_ACADEMIC",
  PARENT = "PARENT",
  UNKNOWN = "UNKNOWN",
}

export enum ProcessingMethodType {
  RULE = "RULE",
  AI = "AI",
  HYBRID = "HYBRID",
  MANUAL = "MANUAL",
}

export enum EventStatus {
  PENDING_REVIEW = "PENDING_REVIEW",
  ACTIVE = "ACTIVE",
  ARCHIVED = "ARCHIVED",
  DELETED = "DELETED",
}

export enum ChangeType {
  CREATE = "CREATE",
  UPDATE = "UPDATE",
  DELETE = "DELETE",
  CHILD_REASSIGN = "CHILD_REASSIGN",
}

export enum DocumentStatus {
  UPLOADED = "UPLOADED",
  QUARANTINED = "QUARANTINED",
  SCANNING = "SCANNING",
  REJECTED = "REJECTED",
  READY_FOR_PROCESSING = "READY_FOR_PROCESSING",
  PROCESSING = "PROCESSING",
  REVIEW_REQUIRED = "REVIEW_REQUIRED",
  COMPLETED = "COMPLETED",
  FAILED = "FAILED",
  DELETED = "DELETED",
}

export enum ConfidenceOutcome {
  AUTO_ACCEPT = "AUTO_ACCEPT",
  REVIEW_REQUIRED = "REVIEW_REQUIRED",
  FAILED = "FAILED",
}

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
