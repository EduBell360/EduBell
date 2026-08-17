import { registerDecorator, type ValidationOptions } from "class-validator";
import { MANUAL_EVENT_CATEGORIES } from "@edubell/shared-types";

/// Deterministic gate for manual event creation (spec §4, Business Rule 9): a parent
/// may only pick from the academic-category allowlist, never an arbitrary string.
/// This is intentionally a plain allowlist check — no AI call for the simple case.
/// Ambiguous cases (e.g. a free-text "Other Academic Activity" description) are
/// handled downstream by the events service, which may consult AIProvider only then.
export function IsAcademicEventType(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: "isAcademicEventType",
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate(value: unknown) {
          return typeof value === "string" && (MANUAL_EVENT_CATEGORIES as string[]).includes(value);
        },
        defaultMessage() {
          return (
            "This app is designed for school, study, exams, competitions and other " +
            "education-related activities. This event doesn't appear to fit that purpose."
          );
        },
      },
    });
  };
}
