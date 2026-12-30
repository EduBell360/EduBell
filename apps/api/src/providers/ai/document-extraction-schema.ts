import { z } from "zod";

/// Brief §11 extraction output schema, hand-authored to mirror it exactly
/// (same convention as packages/shared-types mirroring API DTOs rather than
/// being generated). Enforced two ways, same pattern as the Python worker's
/// schema.py: (1) a hand-authored JSON Schema mirroring this is passed as
/// an Anthropic tool's input_schema so the model is constrained at
/// generation time via forced tool-use, and (2) `validateExtractionResult()`
/// below re-validates defensively anyway and degrades a single bad item
/// (skip it, log a warning) rather than fail the whole document — never
/// trust a model output unchecked.
///
/// Deliberately does NOT reuse apps/document-worker/src/providers/ai/schema.py's
/// EXTRACTION_TOOL_SCHEMA (the old EventType-enum shape) — this is the new,
/// brief-defined shape, versioned independently (see PROMPT_VERSION in
/// prompts/extraction-prompt.ts).

export const DOC_TYPES = [
  "exam_schedule",
  "holiday_notice",
  "event_circular",
  "fee_notice",
  "assignment",
  "ptm_notice",
  "competition",
  "timetable",
  "report_card",
  "general_announcement",
  "not_academic",
] as const;

/// D21: deliberately no "info" value. Undated, non-actionable content is
/// folded into a matching item's `details` or dropped — never its own item.
export const ITEM_TYPES = ["event", "deadline", "requirement", "parent_action", "holiday"] as const;

/// Additive fine-grained category, orthogonal to item_type — mirrors
/// packages/shared-types' FamilyItemCategory 1:1 (the old, pre-Document-Engine
/// EventType taxonomy), kept so EduBell-Mobile's existing per-category
/// icon/color system works unchanged against the new model. Nullable: "never
/// guess" applies here too — an item whose category isn't clearly one of
/// these stays null rather than being forced into the closest guess.
export const CATEGORIES = [
  "EXAM",
  "OLYMPIAD",
  "COMPETITIVE_EXAM",
  "ASSIGNMENT",
  "HOMEWORK",
  "PROJECT",
  "COMPETITION",
  "PTM",
  "SCHOOL_EVENT",
  "SPORTS",
  "FIELD_TRIP",
  "DEADLINE",
  "HOLIDAY",
  "STUDY_ACTIVITY",
  "OTHER_ACADEMIC",
] as const;

export const AudienceScopeSchema = z.enum(["school_wide", "class", "child_specific", "unknown"]);

/// D18: audience is per item, not per document — this shape is reused on
/// each item below. D19: `school_section_label` is copied verbatim by the
/// model and resolved elsewhere (school_section_map, Phase 2) — it is never
/// guessed into grades here.
export const ItemAudienceSchema = z.object({
  school_section_label: z.string().nullable(),
  grades: z.array(z.string()),
  sections: z.array(z.string()),
});

export const ExtractionItemSchema = z.object({
  item_type: z.enum(ITEM_TYPES),
  // .default(null): the provider tool schemas require the model to always
  // emit this, but .nullable().default(null) keeps older fixtures/tests
  // that predate this field (and the L5-cached/canonical-copied item path)
  // parsing cleanly without it.
  category: z.enum(CATEGORIES).nullable().default(null),
  title: z.string(),
  title_en: z.string().nullable(),
  audience: ItemAudienceSchema,
  /// D25: a relative date with no explicit date and no visible sent date
  /// must stay null — never resolved by the model or the backend.
  date_start: z.string().nullable(),
  date_end: z.string().nullable(),
  time: z.string().nullable(),
  requirements: z.array(z.string()),
  parent_action: z.string().nullable(),
  details: z.string().nullable(),
  source_quote: z.string(),
  confidence: z.number().min(0).max(1),
});

export const DocumentExtractionResultSchema = z.object({
  is_academic: z.boolean(),
  language: z.string(),
  doc_type: z.enum(DOC_TYPES),
  audience_scope: AudienceScopeSchema,
  contains_child_name: z.boolean(),
  transcript: z.string(),
  items: z.array(ExtractionItemSchema),
  doc_confidence: z.number().min(0).max(1),
  /// D17: cut-off fragments are still extracted, just flagged — shown to
  /// the parent as a greyed, unticked suggestion, never a warning.
  possibly_cut_off: z.boolean(),
  needs_escalation_reason: z.string().nullable(),
});

export type DocType = (typeof DOC_TYPES)[number];
export type ItemType = (typeof ITEM_TYPES)[number];
export type Category = (typeof CATEGORIES)[number];
export type AudienceScope = z.infer<typeof AudienceScopeSchema>;
export type ItemAudience = z.infer<typeof ItemAudienceSchema>;
export type ExtractionItem = z.infer<typeof ExtractionItemSchema>;
export type DocumentExtractionResult = z.infer<typeof DocumentExtractionResultSchema>;

const LooseResultSchema = DocumentExtractionResultSchema.extend({
  items: z.array(z.unknown()),
});

/// Mirrors apps/document-worker/src/providers/ai/schema.py's
/// validate_candidates(): validates the top-level shape strictly, then
/// drops (rather than fails on) any individual item that doesn't conform,
/// logging why. Throws only if the top-level shape itself is unusable.
export function validateExtractionResult(
  raw: unknown,
  onInvalidItem?: (error: z.ZodError, item: unknown) => void,
): DocumentExtractionResult {
  const loose = LooseResultSchema.parse(raw);
  const items: ExtractionItem[] = [];
  for (const candidate of loose.items) {
    const result = ExtractionItemSchema.safeParse(candidate);
    if (result.success) {
      items.push(result.data);
    } else {
      onInvalidItem?.(result.error, candidate);
    }
  }
  return { ...loose, items };
}
