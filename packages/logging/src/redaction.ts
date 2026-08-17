/// Field paths pino must always redact, wherever they appear in a log object.
/// Spec §52: never log OTP, tokens, API keys, passwords, or complete phone numbers.
/// Wildcards (`*`) match any key at that depth — see pino's redaction path syntax.
export const REDACTED_PATHS: string[] = [
  "otp",
  "*.otp",
  "otpCode",
  "*.otpCode",
  "code", // OTP challenge code specifically; non-OTP "code" fields should be renamed to avoid this
  "*.code",
  "password",
  "*.password",
  "token",
  "*.token",
  "accessToken",
  "*.accessToken",
  "refreshToken",
  "*.refreshToken",
  "authorization",
  "*.authorization",
  "apiKey",
  "*.apiKey",
  "*.apiKey",
  "phoneNumber",
  "*.phoneNumber",
  "documentContent",
  "*.documentContent",
  "ocrText",
  "*.ocrText",
];

export const REDACTION_CENSOR = "[REDACTED]";

/// Masks all but the last 2 digits of a phone number for cases where a partial
/// reference is useful for support/debugging but the full number must not appear.
export function maskPhoneNumber(phoneNumber: string): string {
  if (phoneNumber.length <= 2) return "**";
  return `${"*".repeat(phoneNumber.length - 2)}${phoneNumber.slice(-2)}`;
}
