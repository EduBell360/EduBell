import { ConfidenceOutcome } from "@edubell/shared-types";

export interface CandidateSignals {
  ocrConfidence: number;
  aiConfidence: number;
  childMatchConfidence: number;
  title: string;
  hasAnyDate: boolean;
  allProvidedDatesParse: boolean;
}

export interface ConfidenceScore {
  overall: number;
  reasons: string[];
}

const LOW_SIGNAL_THRESHOLD = 0.6;

/// Combines the signals spec §32 names (OCR confidence, AI confidence, child
/// matching confidence, required-field completeness, date validity) into one
/// score. The spec explicitly says "combine multiple signals" but gives no
/// formula or weights — an unweighted mean of five 0-1 signals is this
/// repo's own engineering default (tunable later without touching callers,
/// since only this function and routeConfidence() below know the formula).
export function scoreCandidate(signals: CandidateSignals): ConfidenceScore {
  const reasons: string[] = [];

  const fieldCompleteness = signals.title.trim() && signals.hasAnyDate ? 1 : 0.3;
  if (!signals.hasAnyDate) reasons.push("no date or deadline was extracted");

  const dateValidity = signals.allProvidedDatesParse ? 1 : 0.3;
  if (!signals.allProvidedDatesParse) reasons.push("a date field could not be parsed");

  if (signals.ocrConfidence < LOW_SIGNAL_THRESHOLD) reasons.push("low OCR confidence on the source document");
  if (signals.aiConfidence < LOW_SIGNAL_THRESHOLD) reasons.push("low AI extraction confidence");
  if (signals.childMatchConfidence < LOW_SIGNAL_THRESHOLD) reasons.push("uncertain which child this event is for");

  const overall = (signals.ocrConfidence + signals.aiConfidence + signals.childMatchConfidence + fieldCompleteness + dateValidity) / 5;
  // Rounded to 3 decimals to match the DB's Decimal(4,3) column precision.
  return { overall: Math.round(overall * 1000) / 1000, reasons };
}

/// Routes a combined score to one of the spec's three named outcomes (§32).
/// Cut points are config-driven engineering defaults (spec gives none) —
/// see CONFIDENCE_AUTO_ACCEPT_MIN/CONFIDENCE_REVIEW_MIN in env.schema.ts.
export function routeConfidence(overall: number, autoAcceptMin: number, reviewMin: number): ConfidenceOutcome {
  if (overall >= autoAcceptMin) return ConfidenceOutcome.AUTO_ACCEPT;
  if (overall >= reviewMin) return ConfidenceOutcome.REVIEW_REQUIRED;
  return ConfidenceOutcome.FAILED;
}
