import { maskEmail, maskPhone } from "./pii-mask.util";

describe("maskPhone", () => {
  it("masks a normal E.164 number, keeping country code + first digits and last 2", () => {
    expect(maskPhone("+919812345678")).toBe("+9198******78");
  });

  it("masks a number with no leading '+'", () => {
    expect(maskPhone("919812345678")).toBe("9198******78");
  });

  it("masks a short number defensively without throwing", () => {
    expect(maskPhone("+1234")).toBe("+****");
    expect(maskPhone("123")).toBe("***");
  });

  it("handles malformed input without throwing", () => {
    expect(maskPhone("abc")).toBe("***");
    expect(() => maskPhone("not-a-phone-number")).not.toThrow();
  });

  it("returns empty string for empty input", () => {
    expect(maskPhone("")).toBe("");
  });
});

describe("maskEmail", () => {
  it("masks the local part to its first character, keeping the full domain", () => {
    expect(maskEmail("vidhi.thakkar@athaca.com")).toBe("v***@athaca.com");
  });

  it("masks a single-character local part", () => {
    expect(maskEmail("a@example.com")).toBe("a***@example.com");
  });

  it("handles malformed input (no '@') without throwing", () => {
    expect(maskEmail("not-an-email")).toBe("n***********");
    expect(() => maskEmail("not-an-email")).not.toThrow();
  });

  it("handles an '@' with no local part", () => {
    expect(maskEmail("@example.com")).toBe("@example.com");
  });

  it("returns empty string for empty input", () => {
    expect(maskEmail("")).toBe("");
  });
});
