import {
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
/// Part 2 may add a generation step once the Prisma schema stabilizes.

export interface Account {
  id: string;
  phoneNumber: string;
  displayName: string | null;
  createdAt: string;
  updatedAt: string;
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

export interface AcademicDocument {
  id: string;
  accountId: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  status: DocumentStatus;
  rejectionReason: string | null;
  createdAt: string;
  updatedAt: string;
}
