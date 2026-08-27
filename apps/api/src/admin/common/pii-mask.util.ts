/// Pure, dependency-free PII masking helpers — no NestJS/Prisma import, so
/// they're trivially unit-testable and reusable from any admin DTO mapper.
/// Every masked field in the admin API routes through here so there is
/// exactly one place a masking bug could exist (see module doc in the plan).
/// Both functions are defensive: malformed/short/empty input is masked as
/// best-effort rather than thrown on — an admin list screen must never 500
/// because of one bad row.

/// Masks an E.164 phone number, keeping the leading "+" + country code and
/// first couple digits, plus the last 2 digits, masking everything between.
/// e.g. "+919812345678" -> "+9198******78".
export function maskPhone(phoneE164: string): string {
  if (!phoneE164) return "";

  const trimmed = phoneE164.trim();
  const hasPlus = trimmed.startsWith("+");
  const digits = hasPlus ? trimmed.slice(1) : trimmed;

  // Too short to meaningfully mask a middle section — mask everything but
  // preserve length/shape rather than throwing.
  if (digits.length <= 4) {
    return (hasPlus ? "+" : "") + "*".repeat(digits.length);
  }

  const prefixLength = Math.min(4, digits.length - 2);
  const prefix = digits.slice(0, prefixLength);
  const suffix = digits.slice(-2);
  const maskedLength = digits.length - prefix.length - suffix.length;

  return `${hasPlus ? "+" : ""}${prefix}${"*".repeat(maskedLength)}${suffix}`;
}

/// Masks an email's local part to a single leading character, keeping the
/// full domain intact. e.g. "vidhi.thakkar@athaca.com" -> "v***@athaca.com".
/// Malformed input (no "@") is masked as best-effort rather than thrown on.
export function maskEmail(email: string): string {
  if (!email) return "";

  const trimmed = email.trim();
  const atIndex = trimmed.indexOf("@");

  if (atIndex === -1) {
    // No "@" — not a recognizable email shape; mask everything but the
    // first character rather than guessing at a domain.
    return trimmed.length <= 1 ? "*".repeat(trimmed.length) : `${trimmed[0]}${"*".repeat(trimmed.length - 1)}`;
  }

  const localPart = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);

  if (localPart.length === 0) {
    return `@${domain}`;
  }

  // Fixed-width mask ("***"), not proportional to local-part length —
  // matches the convention used elsewhere for masked identifiers and avoids
  // leaking local-part length as a side channel.
  return `${localPart[0]}***@${domain}`;
}
