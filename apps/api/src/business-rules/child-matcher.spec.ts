import { matchChild } from "./child-matcher";

const AMIT = { id: "child-amit", firstName: "Amit", lastName: "Shah", grade: "5" };
const PRIYA = { id: "child-priya", firstName: "Priya", lastName: null, grade: "8" };

describe("matchChild", () => {
  it("returns no match with confidence 0 when the account has no children", () => {
    const result = matchChild("Amit", "", []);
    expect(result.childId).toBeNull();
    expect(result.confidence).toBe(0);
  });

  it("matches an explicit first-name mention in childClues with confidence 1 (priority 1)", () => {
    const result = matchChild("Reminder for Amit's exam on Friday", "", [AMIT, PRIYA]);
    expect(result.childId).toBe(AMIT.id);
    expect(result.confidence).toBe(1);
  });

  it("matches an explicit full-name mention", () => {
    const result = matchChild("Notice for Amit Shah, grade 5", "", [AMIT, PRIYA]);
    expect(result.childId).toBe(AMIT.id);
  });

  it("falls back to an unambiguous grade match when no name is mentioned (priority 2)", () => {
    const result = matchChild("Grade 8 students must submit by Monday", "", [AMIT, PRIYA]);
    expect(result.childId).toBe(PRIYA.id);
    expect(result.confidence).toBeGreaterThan(0);
    expect(result.confidence).toBeLessThan(1);
  });

  it("does not guess when a grade mention matches more than one child", () => {
    const twinsSameGrade = [AMIT, { id: "child-2", firstName: "Rohan", lastName: null, grade: "5" }];
    const result = matchChild("Grade 5 students must submit by Monday", "", twinsSameGrade);
    expect(result.childId).toBeNull();
  });

  it("falls back to the only child on the account when there is no clue at all", () => {
    const result = matchChild(null, "", [AMIT]);
    expect(result.childId).toBe(AMIT.id);
    expect(result.confidence).toBeGreaterThan(0);
    expect(result.confidence).toBeLessThan(1);
  });

  it("does NOT guess across multiple children with no resolving clue (spec §31: ask parent)", () => {
    const result = matchChild(null, "", [AMIT, PRIYA]);
    expect(result.childId).toBeNull();
    expect(result.confidence).toBe(0);
  });

  it("does NOT guess when the clue names neither child", () => {
    const result = matchChild("Some other kid entirely", "", [AMIT, PRIYA]);
    expect(result.childId).toBeNull();
  });

  // Regression coverage for a real production bug: a document spanning
  // multiple grades (a school-wide exam datesheet) was silently attaching
  // every unmatched event to the account's only child, even when the
  // event's own childClues explicitly named a different grade.
  describe("grade-mismatch rejection (confirmed production bug)", () => {
    const GRADE_1_CHILD = { id: "child-viaan", firstName: "Viaan", lastName: null, grade: "Grade 1" };

    it("does NOT fall back to the only child when the clue names a different grade", () => {
      const result = matchChild("PT2 Examination of Artificial Intelligence for Classes VI to VIII", "", [GRADE_1_CHILD]);
      expect(result.childId).toBeNull();
      expect(result.confidence).toBe(0);
    });

    it("does NOT fall back when the clue names a single different roman-numeral grade", () => {
      const result = matchChild("Notice for Class VII students", "", [GRADE_1_CHILD]);
      expect(result.childId).toBeNull();
    });

    it("still matches when the clue's grade range includes the only child's grade", () => {
      const result = matchChild("Schedule for Classes I to III", "", [GRADE_1_CHILD]);
      expect(result.childId).toBe(GRADE_1_CHILD.id);
    });

    it("matches a roman-numeral grade mention against a 'Grade N' formatted child grade", () => {
      const result = matchChild("Notice for Class I students", "", [GRADE_1_CHILD]);
      expect(result.childId).toBe(GRADE_1_CHILD.id);
    });

    it("still falls back to the only child when the clue names no grade at all", () => {
      const result = matchChild("Ganesh Chaturthi Holiday", "", [GRADE_1_CHILD]);
      expect(result.childId).toBe(GRADE_1_CHILD.id);
    });
  });

  // Regression coverage for a second real production bug found in the same
  // live test: the AI reliably put grade info in the event's own title
  // ("PT2 Examination... Class VI to VIII") without reliably duplicating it
  // into childClues, which came back empty for every one of 19 real
  // candidates even though most titles named a specific class — silently
  // attaching all 19 to the account's one child regardless of grade.
  describe("grade signal from the event title, not just childClues", () => {
    const GRADE_1_CHILD = { id: "child-viaan", firstName: "Viaan", lastName: null, grade: "Grade 1" };

    it("rejects a different-grade title even when childClues is empty (the exact real-world failure)", () => {
      const result = matchChild(null, "PT2 Examination: Artificial Intelligence Class VI to VIII", [GRADE_1_CHILD]);
      expect(result.childId).toBeNull();
    });

    it("rejects a different-grade title even when childClues is a non-empty but uninformative string", () => {
      const result = matchChild("see attached schedule", "Mid Term Examination: Physics/Economics Class XII", [GRADE_1_CHILD]);
      expect(result.childId).toBeNull();
    });

    it("matches a same-grade title with empty childClues", () => {
      const result = matchChild(null, "Mid Term Examination: EVS Class I", [GRADE_1_CHILD]);
      expect(result.childId).toBe(GRADE_1_CHILD.id);
    });

    it("matches an explicit name mentioned only in the title", () => {
      const result = matchChild(null, "Reminder for Amit's exam on Friday", [AMIT, PRIYA]);
      expect(result.childId).toBe(AMIT.id);
    });
  });
});
