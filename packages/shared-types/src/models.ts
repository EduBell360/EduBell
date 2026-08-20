import {
  AccountStatus,
  ChildStatus,
  ConfidenceOutcome,
  CreatedByType,
  DocumentStatus,
  EventStatus,
  EventType,
  InputSourceType,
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
  childId: string;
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
