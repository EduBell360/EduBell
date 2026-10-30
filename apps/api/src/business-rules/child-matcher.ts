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

const ROMAN_NUMERALS: ReadonlyArray<readonly [string, number]> = [
  // Longest-first so the alternation below tries "viii" before "vi" before "v"
  // etc. — otherwise a greedy-but-short match would swallow only part of a
  // longer numeral (e.g. matching "vi" inside "viii" and leaving "ii" dangling).
  ["xii", 12],
  ["xi", 11],
  ["x", 10],
  ["ix", 9],
  ["viii", 8],
  ["vii", 7],
  ["vi", 6],
  ["v", 5],
  ["iv", 4],
  ["iii", 3],
  ["ii", 2],
  ["i", 1],
];
const ROMAN_ALTERNATION = ROMAN_NUMERALS.map(([token]) => token).join("|");
const NUMBER_TOKEN = `(?:\\d{1,2}|${ROMAN_ALTERNATION})`;

function numberTokenToInt(token: string): number {
  if (/^\d+$/.test(token)) return Number(token);
  const roman = ROMAN_NUMERALS.find(([numeral]) => numeral === token);
  return roman ? roman[1] : Number.NaN;
}

/// A child's own `grade` field is free text with no enforced format — real
/// data seen in production includes both bare numbers ("5") and prefixed
/// text ("Grade 1"). Strips an optional class/grade/std prefix, then parses
/// either an arabic number or a roman numeral.
function parseChildGradeNumber(grade: string | null): number | null {
  if (!grade) return null;
  const cleaned = grade
    .toLowerCase()
    .trim()
    .replace(/^(?:class(?:es)?|grades?|std\.?)\s*/, "")
    .trim();
  if (!cleaned) return null;
  const n = numberTokenToInt(cleaned);
  return Number.isNaN(n) ? null : n;
}

/// Extracts every grade/class number an AI-generated childClues string
/// explicitly names — arabic ("Grade 8", "Class 1") or roman ("Class VII"),
/// including ranges ("Classes VI to VIII" -> 6, 7, 8). Anchored on a
/// class/grade/std keyword so a bare number elsewhere in the text (a date, a
/// room number) is never mistaken for a grade — unlike parseChildGradeNumber
/// above, this is deliberately narrow rather than lenient, since a false
/// positive here would silently misassign an event to the wrong child.
function extractClueGradeNumbers(clue: string): number[] {
  const lower = clue.toLowerCase();
  const numbers = new Set<number>();

  const rangeRe = new RegExp(`\\b(?:class(?:es)?|grades?|std\\.?)\\s+(${NUMBER_TOKEN})\\s*(?:to|-|–)\\s*(${NUMBER_TOKEN})\\b`, "g");
  for (const match of lower.matchAll(rangeRe)) {
    const start = numberTokenToInt(match[1]);
    const end = numberTokenToInt(match[2]);
    if (!Number.isNaN(start) && !Number.isNaN(end) && start <= end) {
      for (let n = start; n <= end; n += 1) numbers.add(n);
    }
  }

  const singleRe = new RegExp(`\\b(?:class(?:es)?|grades?|std\\.?)\\s+(${NUMBER_TOKEN})\\b`, "g");
  for (const match of lower.matchAll(singleRe)) {
    const n = numberTokenToInt(match[1]);
    if (!Number.isNaN(n)) numbers.add(n);
  }

  return [...numbers];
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
///
/// The "only child" fallback is gated on the clue naming NO grade/class at
/// all — a real production bug (confirmed against a live multi-grade exam
/// datesheet) let it fire even when the clue explicitly named a *different*
/// grade than the account's only child, silently attaching e.g. a
/// "Classes VI to VIII" event to a Grade 1 child. Once the clue names any
/// specific grade(s), matching is scoped to those grades only — falling
/// back to "only child" at that point would defeat the entire point of the
/// clue.
///
/// eventTitle is folded into the same search text as childClues, not
/// treated as a separate/weaker signal — confirmed against real AI output
/// (a live multi-grade datesheet) that the model reliably puts grade info
/// in the event's own title ("PT2 Examination... Class VI to VIII") without
/// reliably duplicating it into childClues, which came back empty for
/// every one of 19 candidates in that run even though most titles named a
/// specific class. Relying on childClues alone would have silently
/// attached all 19 to the account's one child regardless of grade.
export function matchChild(childClues: string | null | undefined, eventTitle: string, children: ChildLite[]): ChildMatchResult {
  if (children.length === 0) {
    return { childId: null, confidence: 0, reason: "the account has no children yet" };
  }

  const clue = `${childClues ?? ""} ${eventTitle}`.toLowerCase().trim();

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
    // grade/class mention(s), arabic or roman, single value or range.
    const clueGrades = extractClueGradeNumbers(clue);
    if (clueGrades.length > 0) {
      const gradeMatches = children.filter((child) => {
        const childGrade = parseChildGradeNumber(child.grade);
        return childGrade !== null && clueGrades.includes(childGrade);
      });
      if (gradeMatches.length === 1) {
        return { childId: gradeMatches[0].id, confidence: 0.85, reason: "matched by grade mentioned in the document" };
      }
      if (gradeMatches.length > 1) {
        return { childId: null, confidence: 0, reason: "grade mentioned in the document matches more than one child" };
      }
      // The clue names specific grade(s), but none of your children are in
      // them — do not fall back to "only child" here, that would attach an
      // event meant for a different grade entirely.
      return { childId: null, confidence: 0, reason: "the grade mentioned in the document doesn't match any of your children" };
    }
  }

  // Priority 4 (degenerate case, see doc comment above) — only reached when
  // the clue named no grade/class at all, so there's genuinely nothing to
  // contradict assuming it's about the account's only child.
  if (children.length === 1) {
    return { childId: children[0].id, confidence: 0.7, reason: "the only child on the account" };
  }

  // Priority 5 / "do not guess": multiple children, nothing resolved it.
  return { childId: null, confidence: 0, reason: "multiple children on the account and no clue identifies which one" };
}
