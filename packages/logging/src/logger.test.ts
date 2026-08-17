import { Writable } from "node:stream";
import { describe, expect, it } from "vitest";
import { createLogger } from "./logger";
import { maskPhoneNumber } from "./redaction";

describe("createLogger redaction", () => {
  it("redacts OTP codes and phone numbers from log output", () => {
    const chunks: string[] = [];
    const sink = new Writable({
      write(chunk, _encoding, callback) {
        chunks.push(chunk.toString());
        callback();
      },
    });

    const logger = createLogger({ serviceName: "test", pretty: false, destination: sink });
    logger.info({ otp: "123456", phoneNumber: "+919876543210" }, "OTP requested");

    const line = chunks.join("");
    expect(line).not.toContain("123456");
    expect(line).not.toContain("9876543210");
    expect(line).toContain("[REDACTED]");
  });
});

describe("maskPhoneNumber", () => {
  it("keeps only the last 2 digits visible", () => {
    expect(maskPhoneNumber("+919876543210")).toBe("***********10");
  });
});
