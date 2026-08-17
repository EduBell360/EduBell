import { ScreenPlaceholder } from "@edubell/ui";

/// Login screen (spec §39, screen 2). Wired to POST /api/v1/auth/otp/request
/// in Part 11.
export default function LoginScreen() {
  return <ScreenPlaceholder title="Log in" note="Phone number entry — wired in Part 11." />;
}
