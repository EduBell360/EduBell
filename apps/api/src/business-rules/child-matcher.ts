export interface ChildLite {
  id: string;
  firstName: string;
  lastName: string | null;
  grade: string | null;
}

export interface ChildMatchResult {
  childId: string | null;
  confidence: number;
  reason: string;
}

/// Deterministic child-matching (spec §31) — AI-assisted matching is
/// explicitly last (#5) in the spec's own priority order, after every
/// signal this function can check without another model call. Two of the
/// spec's five signals have no server-side equivalent given the current
/// schema/stateless API — "class/section" (#3, no such field on Child) and
/// "parent's current child context" (#4, no session/UI-state concept
/// exists here) — so #4 is approximated as "the account's only child" when
/// no explicit clue resolves it, which is the common single-child case the
/// spirit of #4 is really about. Never guesses across multiple children
/// with no resolving signal — returns childId: null instead (§31: "Do NOT
/// guess. Ask parent to select the child.").
export function matchChild(childClues: string | null | undefined, children: ChildLite[]): ChildMatchResult {
  if (children.length === 0) {
    return { childId: null, confidence: 0, reason: "the account has no children yet" };
  }

  const clue = (childClues ?? "").toLowerCase().trim();

  if (clue) {
    // Priority 1: explicit child name mention.
    const nameMatch = children.find((child) => {
      const first = child.firstName.toLowerCase();
      const full = `${child.firstName} ${child.lastName ?? ""}`.toLowerCase().trim();
      return clue.includes(first) || (Boolean(child.lastName) && clue.includes(full));
    });
    if (nameMatch) {
      return { childId: nameMatch.id, confidence: 1, reason: "explicit child name found in the document" };
    }

    // Priority 2 (approximated — spec also lists "known school", which
    // isn't a signal the AI extraction step captures as a distinct clue):
    // an unambiguous grade mention.
    const gradeMatches = children.filter((child) => child.grade && clue.includes(child.grade.toLowerCase()));
    if (gradeMatches.length === 1) {
      return { childId: gradeMatches[0].id, confidence: 0.85, reason: "matched by grade mentioned in the document" };
    }
  }

  // Priority 4 (degenerate case, see doc comment above).
  if (children.length === 1) {
    return { childId: children[0].id, confidence: 0.7, reason: "the only child on the account" };
  }

  // Priority 5 / "do not guess": multiple children, nothing resolved it.
  return { childId: null, confidence: 0, reason: "multiple children on the account and no clue identifies which one" };
}
