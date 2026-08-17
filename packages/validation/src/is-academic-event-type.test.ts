import "reflect-metadata";
import { validate } from "class-validator";
import { describe, expect, it } from "vitest";
import { EventType } from "@edubell/shared-types";
import { IsAcademicEventType } from "./is-academic-event-type";

class TestDto {
  @IsAcademicEventType()
  eventType!: string;
}

/// Covers Business Rule 9 (spec §4/§68): manual event creation must
/// deterministically reject non-academic categories, with no AI call for
/// the simple case. This validator is that deterministic gate.
describe("IsAcademicEventType", () => {
  it("accepts every value in the manual-event allowlist", async () => {
    for (const value of [
      EventType.EXAM,
      EventType.OLYMPIAD,
      EventType.COMPETITIVE_EXAM,
      EventType.SCHOOL_EVENT,
      EventType.ASSIGNMENT,
      EventType.PROJECT,
      EventType.STUDY_ACTIVITY,
      EventType.DEADLINE,
      EventType.OTHER_ACADEMIC,
    ]) {
      const dto = new TestDto();
      dto.eventType = value;
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    }
  });

  it("rejects an event type that exists in the taxonomy but isn't manually assignable", async () => {
    // HOMEWORK is a valid EventType overall (spec §15) but is deliberately
    // excluded from the manual-entry allowlist (spec §4's suggested
    // categories) — extraction-only, not something a parent picks by hand.
    const dto = new TestDto();
    dto.eventType = EventType.HOMEWORK;
    const errors = await validate(dto);
    expect(errors).toHaveLength(1);
  });

  it("rejects a generic non-academic category with the spec's exact rejection message", async () => {
    const dto = new TestDto();
    dto.eventType = "BIRTHDAY_PARTY";
    const errors = await validate(dto);
    expect(errors).toHaveLength(1);
    expect(Object.values(errors[0].constraints ?? {})[0]).toContain(
      "This app is designed for school, study, exams, competitions",
    );
  });

  it("rejects non-string values without throwing", async () => {
    const dto = new TestDto();
    // @ts-expect-error deliberately wrong type to prove the validator doesn't crash
    dto.eventType = 12345;
    const errors = await validate(dto);
    expect(errors).toHaveLength(1);
  });
});
