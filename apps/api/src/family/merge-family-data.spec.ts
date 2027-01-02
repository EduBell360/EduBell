import { isSameEvent, pairSameChildren } from "./merge-family-data";

const child = (id: string, firstName: string, dob: string | null) => ({ id, firstName, dateOfBirth: dob ? new Date(dob) : null });
const event = (fields: object = {}) => ({ childId: "c", title: "Sports day", dateStart: new Date("2027-02-01"), dateEnd: null, time: null, location: null, details: null, uploadId: null, ...fields });

describe("pairSameChildren", () => {
  it("pairs on first name and date of birth, and uses each child once", () => {
    const pairs = pairSameChildren(
      [child("a1", " aarav ", "2018-05-02"), child("a2", "Aarav", "2018-05-02"), child("a3", "Diya", "2020-01-01"), child("a4", "Ivaan", null)],
      [child("b1", "Aarav", "2018-05-02"), child("b3", "Diya", "2020-01-02"), child("b4", "Ivaan", null)],
    );
    expect(pairs.map((p) => [p.from.id, p.to.id])).toEqual([["a1", "b1"]]);
  });
});

describe("isSameEvent", () => {
  it.each([
    ["the same child, date and title", {}, {}, true],
    ["one has more filled in", { time: "09:30", details: "Bring water" }, {}, true],
    ["another child", { childId: "d" }, {}, false],
    ["another date", { dateStart: new Date("2027-02-02") }, {}, false],
    ["another time", { time: "09:30" }, { time: "11:00" }, false],
    ["different notes", { details: "Bring water" }, { details: "Wear white" }, false],
    ["different wording from one document", { details: "Bring water", uploadId: "u" }, { details: "Water bottle", uploadId: "u" }, true],
    ["no date", { dateStart: null }, { dateStart: null }, false],
  ])("%s", (_name, a, b, expected) => {
    expect(isSameEvent(event(a), event(b))).toBe(expected);
  });
});
