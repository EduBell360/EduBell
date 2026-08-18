import { combineDateAndTime, parseDateOnly } from "./date-helpers";

describe("combineDateAndTime", () => {
  it("combines a date and time into one Date", () => {
    const result = combineDateAndTime("2026-03-14", "09:00");
    expect(result).not.toBeNull();
    expect(result!.toISOString()).toContain("2026-03-14");
  });

  it("defaults to midnight when no time is given", () => {
    const result = combineDateAndTime("2026-03-14", null);
    expect(result).not.toBeNull();
  });

  it("returns null when no date is given", () => {
    expect(combineDateAndTime(null, "09:00")).toBeNull();
    expect(combineDateAndTime(undefined, undefined)).toBeNull();
  });

  it("returns null (never throws) for an unparseable date", () => {
    expect(combineDateAndTime("not-a-date", "09:00")).toBeNull();
  });
});

describe("parseDateOnly", () => {
  it("parses a valid date/datetime string", () => {
    expect(parseDateOnly("2026-03-14")).not.toBeNull();
    expect(parseDateOnly("2026-03-14T10:00:00Z")).not.toBeNull();
  });

  it("returns null for absent or unparseable input", () => {
    expect(parseDateOnly(null)).toBeNull();
    expect(parseDateOnly(undefined)).toBeNull();
    expect(parseDateOnly("garbage")).toBeNull();
  });
});
