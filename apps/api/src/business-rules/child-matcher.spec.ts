import { matchChild } from "./child-matcher";

const AMIT = { id: "child-amit", firstName: "Amit", lastName: "Shah", grade: "5" };
const PRIYA = { id: "child-priya", firstName: "Priya", lastName: null, grade: "8" };

describe("matchChild", () => {
  it("returns no match with confidence 0 when the account has no children", () => {
    const result = matchChild("Amit", []);
    expect(result.childId).toBeNull();
    expect(result.confidence).toBe(0);
  });

  it("matches an explicit first-name mention with confidence 1 (priority 1)", () => {
    const result = matchChild("Reminder for Amit's exam on Friday", [AMIT, PRIYA]);
    expect(result.childId).toBe(AMIT.id);
    expect(result.confidence).toBe(1);
  });

  it("matches an explicit full-name mention", () => {
    const result = matchChild("Notice for Amit Shah, grade 5", [AMIT, PRIYA]);
    expect(result.childId).toBe(AMIT.id);
  });

  it("falls back to an unambiguous grade match when no name is mentioned (priority 2)", () => {
    const result = matchChild("Grade 8 students must submit by Monday", [AMIT, PRIYA]);
    expect(result.childId).toBe(PRIYA.id);
    expect(result.confidence).toBeGreaterThan(0);
    expect(result.confidence).toBeLessThan(1);
  });

  it("does not guess when a grade mention matches more than one child", () => {
    const twinsSameGrade = [AMIT, { id: "child-2", firstName: "Rohan", lastName: null, grade: "5" }];
    const result = matchChild("Grade 5 students must submit by Monday", twinsSameGrade);
    expect(result.childId).toBeNull();
  });

  it("falls back to the only child on the account when there is no clue at all", () => {
    const result = matchChild(null, [AMIT]);
    expect(result.childId).toBe(AMIT.id);
    expect(result.confidence).toBeGreaterThan(0);
    expect(result.confidence).toBeLessThan(1);
  });

  it("does NOT guess across multiple children with no resolving clue (spec §31: ask parent)", () => {
    const result = matchChild(null, [AMIT, PRIYA]);
    expect(result.childId).toBeNull();
    expect(result.confidence).toBe(0);
  });

  it("does NOT guess when the clue names neither child", () => {
    const result = matchChild("Some other kid entirely", [AMIT, PRIYA]);
    expect(result.childId).toBeNull();
  });
});
