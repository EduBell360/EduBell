export interface MaskableChild {
  firstName: string;
  lastName: string | null;
}

// Indian phone numbers: optional +91/91/0 prefix, then a 10-digit number
// starting 6-9 (TRAI numbering plan) — deliberately conservative (misses
// landlines/short codes) since a false negative here just leaves a number
// unmasked, while a false positive could eat real document content.
const PHONE_RE = /(?:\+?91[-\s]?|0)?[6-9]\d{9}\b/g;

/// Text-path PII masking (brief §13/§14: "mask child names/parent names/
/// phone numbers" before sending text to Haiku — "image path sends images
/// as captured... names on images cannot be masked"). This is the Node-side
/// real implementation for the new Document Engine text path; the legacy
/// Python worker's own PII provider is a documented no-op stub and is left
/// untouched (dead code, removed only once the legacy pipeline itself is in
/// step 4's removal pass).
export function maskPii(text: string, children: MaskableChild[], parentDisplayName: string | null): string {
  let masked = text;

  for (const child of children) {
    if (child.firstName) {
      masked = masked.replace(new RegExp(`\\b${escapeRegExp(child.firstName)}\\b`, "gi"), "[child]");
    }
    if (child.lastName) {
      masked = masked.replace(new RegExp(`\\b${escapeRegExp(child.lastName)}\\b`, "gi"), "[child]");
    }
  }

  if (parentDisplayName) {
    masked = masked.replace(new RegExp(`\\b${escapeRegExp(parentDisplayName)}\\b`, "gi"), "[parent]");
  }

  masked = masked.replace(PHONE_RE, "[phone]");

  return masked;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
