/// Delivery-only abstraction (spec §7, §11, Decision D1). OTP generation,
/// hashing, TTL and verification live in AuthService/otp_challenges — this
/// interface's only job is getting a code to the parent's phone, so the SMS
/// vendor (MSG91, Twilio, Gupshup, ...) stays swappable without touching auth logic.
export interface OTPProvider {
  sendOTP(phoneNumber: string, code: string): Promise<void>;
}

export const OTP_PROVIDER = Symbol("OTP_PROVIDER");
