import "reflect-metadata";
import { validate } from "class-validator";
import { describe, expect, it } from "vitest";
import { IsE164PhoneNumber } from "./is-e164-phone-number";

class TestDto {
  @IsE164PhoneNumber()
  phoneNumber!: string;
}

describe("IsE164PhoneNumber", () => {
  it("accepts a valid Indian E.164 number", async () => {
    const dto = new TestDto();
    dto.phoneNumber = "+919876543210";
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });

  it.each(["9876543210", "+91 98765 43210", "+0987654321", "not-a-phone", ""])(
    "rejects malformed input: %s",
    async (value) => {
      const dto = new TestDto();
      dto.phoneNumber = value;
      const errors = await validate(dto);
      expect(errors).toHaveLength(1);
    },
  );
});
