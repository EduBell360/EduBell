import { reminderBody, reviewPushCopy } from "./push-copy";

// 20:00 UTC on 14 Jan is already 01:30 on 15 Jan in India.
const now = new Date("2027-01-14T20:00:00Z");
const on = (date: string) => new Date(`${date}T00:00:00Z`);

describe("push copy", () => {
  it.each([
    [{ itemType: "event", dateStart: on("2027-01-15"), time: "09:30" }, "Aarav", "Today, 9:30 AM · Aarav"],
    [{ itemType: "event", dateStart: on("2027-01-16"), time: "2:15 pm" }, "Aarav", "Tomorrow, 2:15 PM · Aarav"],
    [{ itemType: "deadline", dateStart: on("2027-01-16"), time: null }, "Aarav", "Due tomorrow · Aarav"],
    [{ itemType: "holiday", dateStart: on("2027-01-16"), time: "00:00" }, null, "Tomorrow"],
    [{ itemType: "event", dateStart: on("2027-01-16"), time: "after assembly" }, null, "Tomorrow"],
    [{ itemType: "event", dateStart: on("2027-01-18"), time: "12:00" }, null, "Mon, 18 Jan, 12:00 PM"],
  ])("reminder %#", (item, child, expected) => {
    expect(reminderBody(item, child, now)).toBe(expected);
  });

  it("names the document and how many events it held", () => {
    expect(reviewPushCopy(3, "Holiday List.pdf")).toEqual({
      title: "3 events found in Holiday List.pdf",
      body: "Review them to add them to your calendar.",
    });
    expect(reviewPushCopy(1, null)).toEqual({ title: "1 event found", body: "Review it to add it to your calendar." });
  });
});
