export interface FamilyChildLite {
  id: string;
  grade: string | null;
  section: string | null;
}

/// Matches ItemAudience's own §11 field naming (document-extraction-schema.ts)
/// verbatim rather than translating to camelCase — this is consumed
/// directly from a parsed ExtractionItem.audience, not a separately
/// constructed DTO.
export interface ItemAudienceLite {
  school_section_label: string | null;
  grades: string[];
  sections: string[];
}

export interface SchoolSectionDefault {
  label: string;
  resolvedGrades: string[];
  resolvedSections: string[];
}

export type ItemChildMatchResult =
  // Resolved to exactly one child.
  | { kind: "matched"; childId: string; confidence: number }
  // Audience is genuinely empty (brief D18: "empty audience = whole
  // school") — every child in the family can see this item; this is NOT an
  // ambiguity to ask about, it's the item's actual intended scope.
  | { kind: "whole_family" }
  // A school_section_label exists but isn't resolved to grades/sections yet
  // (D19: fewer than 3 matching parent answers so far, and no admin
  // override) — surfaces as a SECTION_LABEL review question, distinct from
  // ambiguous_child below so the review card can ask the right question.
  | { kind: "ambiguous_section_label"; reason: string }
  // Audience resolves to grades/sections but doesn't land on exactly one
  // child — brief's "never guess" rule (§1): surfaces as a CHILD review
  // question instead.
  | { kind: "ambiguous_child"; reason: string };

function normalizeGrade(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/^(?:class(?:es)?|grades?|std\.?)\s*/, "")
    .trim();
}

function gradesOverlap(itemGrades: string[], childGrade: string | null): boolean {
  if (!childGrade) return false;
  const normalizedChild = normalizeGrade(childGrade);
  return itemGrades.some((g) => normalizeGrade(g) === normalizedChild);
}

function sectionsOverlap(itemSections: string[], childSection: string | null): boolean {
  if (!childSection) return false;
  const normalizedChild = childSection.toLowerCase().trim();
  return itemSections.some((s) => s.toLowerCase().trim() === normalizedChild);
}

/// Deterministic per-item child matching for the Document Engine pipeline
/// (brief D18/D19/D24) — a structural sibling of business-rules/child-matcher.ts,
/// but operating on the §11 schema's already-structured per-item
/// `audience.grades`/`sections` rather than a free-text clue string, since
/// the new extraction schema gives Claude no reason to write prose about
/// audience at all (D18: "Audience is set per item"). D19's
/// school_section_label is resolved first via the school's learned section
/// map (sectionDefault, looked up by the caller — brief: "a label becomes
/// the school default after 3 matching answers"), falling through to
/// grades/sections once resolved_grades is known.
export function matchChildForItem(
  audience: ItemAudienceLite,
  children: FamilyChildLite[],
  sectionDefault: SchoolSectionDefault | null,
): ItemChildMatchResult {
  if (children.length === 0) {
    return { kind: "ambiguous_child", reason: "the account has no children yet" };
  }

  let grades = audience.grades;
  let sections = audience.sections;

  // D19: a school_section_label the model copied verbatim resolves through
  // the per-school map once enough parents have answered the same question
  // the same way — never guessed from the label text itself.
  if (grades.length === 0 && sections.length === 0 && audience.school_section_label && sectionDefault) {
    grades = sectionDefault.resolvedGrades;
    sections = sectionDefault.resolvedSections;
  }

  // Genuinely whole-school/whole-document scope (brief D18) — not an
  // unresolved question, the item intentionally applies broadly.
  if (grades.length === 0 && sections.length === 0 && !audience.school_section_label) {
    return { kind: "whole_family" };
  }

  // A school_section_label exists but isn't resolved yet (fewer than 3
  // matching parent answers so far) — a real open question, not guessable.
  if (grades.length === 0 && sections.length === 0 && audience.school_section_label) {
    return { kind: "ambiguous_section_label", reason: `school section label "${audience.school_section_label}" is not yet mapped to a grade/section` };
  }

  let candidates = children.filter((child) => gradesOverlap(grades, child.grade));
  if (sections.length > 0) {
    const bySection = candidates.filter((child) => sectionsOverlap(sections, child.section));
    // Only narrow by section if it actually narrows something — a family
    // with no section data recorded for any child shouldn't be punished for
    // a signal it has no way to match.
    if (bySection.length > 0) candidates = bySection;
  }

  if (candidates.length === 1) {
    return { kind: "matched", childId: candidates[0].id, confidence: sections.length > 0 ? 0.95 : 0.85 };
  }
  if (candidates.length > 1) {
    return { kind: "ambiguous_child", reason: "more than one child matches this item's grade/section" };
  }
  return { kind: "ambiguous_child", reason: "no child's grade/section matches this item's audience" };
}

/// D24: the child the parent picked when uploading settles every item the
/// document itself leaves open. An item that names another child's grade keeps
/// its own match, and one that names a grade other than the picked child's is
/// still asked about.
export function matchChildForItemWithHint(
  audience: ItemAudienceLite,
  children: FamilyChildLite[],
  sectionDefault: SchoolSectionDefault | null,
  childIdHint: string | null,
): ItemChildMatchResult {
  const match = matchChildForItem(audience, children, sectionDefault);
  const hinted = children.find((child) => child.id === childIdHint);
  if (!hinted || match.kind === "matched") return match;

  const namesGrade = audience.grades.length > 0 || sectionDefault !== null;
  if (match.kind === "ambiguous_child" && hinted.grade && namesGrade) {
    if (matchChildForItem(audience, [hinted], sectionDefault).kind !== "matched") return match;
  }
  return { kind: "matched", childId: hinted.id, confidence: 1 };
}
