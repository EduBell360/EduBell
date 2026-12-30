export interface ChildSchoolLite {
  schoolId: string | null;
}

/// Brief §9's cross-family reuse and D19's school_section_map are both keyed
/// by school — this backend has no explicit "family's school" field (a
/// family is scoped by accountId, a school is linked per-child via
/// Child.schoolId), so the uploading family's school is derived from its
/// children. "Never guess" (brief §1) applies here too: if the account's
/// children attend different schools (or none has a schoolId at all), there
/// is no single answer, so this returns null — cross-family reuse and
/// section-map lookups simply don't apply for that upload rather than
/// picking one school arbitrarily.
export function deriveAccountSchoolId(children: ChildSchoolLite[]): string | null {
  const schoolIds = new Set(children.map((c) => c.schoolId).filter((id): id is string => id !== null));
  return schoolIds.size === 1 ? [...schoolIds][0] : null;
}
