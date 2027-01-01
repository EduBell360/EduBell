import { matchChildForItemWithHint } from "./item-child-matcher";

const aarav = { id: "aarav", grade: "Grade 7", section: null };
const diya = { id: "diya", grade: "Grade 4", section: null };
const noGrade = { id: "baby", grade: null, section: null };
const family = [aarav, diya, noGrade];
const audience = (grades: string[] = [], label: string | null = null) => ({ grades, sections: [], school_section_label: label });
const match = (a: ReturnType<typeof audience>, hint: string | null) => matchChildForItemWithHint(a, family, null, hint);

describe("matchChildForItemWithHint", () => {
  it("gives whole-school and unresolved-section items to the picked child", () => {
    expect(match(audience(), "diya")).toMatchObject({ kind: "matched", childId: "diya" });
    expect(match(audience([], "Primary"), "diya")).toMatchObject({ kind: "matched", childId: "diya" });
  });

  it("keeps an item that names another child's grade with that child", () => {
    expect(match(audience(["7"]), "diya")).toMatchObject({ kind: "matched", childId: "aarav" });
  });

  it("still asks when the item names a grade that is not the picked child's", () => {
    expect(match(audience(["9"]), "diya").kind).toBe("ambiguous_child");
  });

  it("uses the picked child when their own grade is not recorded", () => {
    expect(match(audience(["9"]), "baby")).toMatchObject({ kind: "matched", childId: "baby" });
  });

  it("changes nothing without a pick, or with a child outside the family", () => {
    expect(match(audience(), null).kind).toBe("whole_family");
    expect(match(audience(), "stranger").kind).toBe("whole_family");
  });
});
