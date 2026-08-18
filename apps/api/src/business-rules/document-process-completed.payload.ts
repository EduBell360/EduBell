/// Shape of the DOCUMENT_PROCESS_COMPLETED queue message published by the
/// Python worker's process_requested_handler (Part 19/20). This is an
/// internal message from our own worker, not external user input, so it's a
/// plain interface rather than a class-validator DTO — the HTTP validation
/// pipe never sees queue messages.
export interface CandidateEventPayload {
  title: string;
  eventType: string;
  date?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  deadline?: string | null;
  location?: string | null;
  childClues?: string | null;
  description?: string | null;
  sourcePage?: number | null;
  confidence: number;
}

export interface DocumentProcessCompletedPayload {
  documentId: string;
  accountId: string;
  status: "COMPLETED" | "FAILED";
  reason?: string;
  ocrConfidence?: number;
  isAcademicallyRelevant?: boolean;
  events?: CandidateEventPayload[];
  aiModel?: string;
  aiPromptVersion?: string;
}
