import { registerDecorator, type ValidationOptions } from "class-validator";

const E164_PATTERN = /^\+[1-9]\d{7,14}$/;

/// Basic E.164 shape check (e.g. +919876543210). Auth0/the OTP provider perform
/// the authoritative validation; this is a fast client/DTO-level sanity check only.
export function IsE164PhoneNumber(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: "isE164PhoneNumber",
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate(value: unknown) {
          return typeof value === "string" && E164_PATTERN.test(value);
        },
        defaultMessage() {
          return "Phone number must be in E.164 format, e.g. +919876543210";
        },
      },
    });
  };
}
