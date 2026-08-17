import { ScreenPlaceholder } from "@edubell/ui";

/// OTP Verification screen (spec §39, screen 3). Wired to POST
/// /api/v1/auth/otp/verify in Part 11.
export default function OtpVerifyScreen() {
  return <ScreenPlaceholder title="Verify OTP" note="Code entry — wired in Part 11." />;
}
