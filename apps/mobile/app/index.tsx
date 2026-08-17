import { ScreenPlaceholder } from "@edubell/ui";

/// Splash screen (spec §39, screen 1). Part 11 adds the real auth-state check
/// and redirect to (auth)/login or (app)/dashboard.
export default function SplashScreen() {
  return <ScreenPlaceholder title="EduBell" note="Loading…" />;
}
