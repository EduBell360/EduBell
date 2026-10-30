import { Ionicons } from "@expo/vector-icons";

/// Shared by the Processing Status screen and the Inbox tab so
/// the two never drift on what a given DocumentStatus is called or looks
/// like.
export const DOCUMENT_STATUS_COPY: Record<string, string> = {
  UPLOADED: "Received — starting the security scan.",
  QUARANTINED: "Waiting for the security scan.",
  SCANNING: "Running a security scan…",
  REJECTED: "This file was rejected and can't be processed.",
  READY_FOR_PROCESSING: "Queued for text extraction.",
  PROCESSING: "Reading the document and finding events…",
  REVIEW_REQUIRED: "We found some events — take a look.",
  COMPLETED: "All done — events have been added.",
  FAILED: "Something went wrong processing this document.",
  DELETED: "This document was deleted.",
};

export const DOCUMENT_STATUS_ICON: Record<string, keyof typeof Ionicons.glyphMap> = {
  UPLOADED: "cloud-done-outline",
  QUARANTINED: "shield-checkmark-outline",
  SCANNING: "shield-checkmark-outline",
  REJECTED: "close-circle-outline",
  READY_FOR_PROCESSING: "hourglass-outline",
  PROCESSING: "sparkles-outline",
  REVIEW_REQUIRED: "eye-outline",
  COMPLETED: "checkmark-circle-outline",
  FAILED: "alert-circle-outline",
  DELETED: "trash-outline",
};

export const DOCUMENT_TERMINAL_STATUSES = new Set(["COMPLETED", "REVIEW_REQUIRED", "REJECTED", "FAILED", "DELETED"]);

export function isDocumentFailureStatus(status: string): boolean {
  return status === "REJECTED" || status === "FAILED";
}
