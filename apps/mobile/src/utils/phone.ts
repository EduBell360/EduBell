/// Every parent-facing input is a bare 10-digit Indian mobile number (spec
/// §11 targets Indian parents) — this is the one place that turns it into
/// the E.164 shape the API's IsE164PhoneNumber validator requires.
export function toE164IndianPhoneNumber(rawInput: string): string {
  const digits = rawInput.replace(/\D/g, "");
  return `+91${digits}`;
}

export function isValidIndianMobileNumber(rawInput: string): boolean {
  const digits = rawInput.replace(/\D/g, "");
  return /^[6-9]\d{9}$/.test(digits);
}
