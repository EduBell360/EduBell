/// Design tokens matching the EduBell logo (yellow bell + green graduation
/// cap on a warm cream background). Brand colors (primary green, accentYellow)
/// drive actions/highlights; content screens stay on a warm off-white
/// background so dense lists and forms stay readable — the brand palette is
/// an accent, not a wash over every screen. Softened to cooler, muted sage/
/// champagne tones (per user feedback comparing against reference calendar
/// mockups) rather than the original saturated forest-green + bright-yellow
/// pairing — same hues, lower saturation, so every screen built against
/// these tokens (buttons, tab bar, calendar highlights) picked up the softer
/// look automatically with no per-screen changes.
export const colors = {
  background: "#FBFBF6",
  surface: "#FFFFFF",
  surfaceMuted: "#FFF8E1",
  primary: "#4F7965",
  primaryDark: "#35544A",
  primaryLight: "#E7EFEA",
  primaryText: "#FFFFFF",
  accentYellow: "#D9B854",
  accentBlue: "#6E93BE",
  brandBackground: "#F0E4BE",
  text: "#1C2B1E",
  textSecondary: "#3F4B41",
  textMuted: "#6B7280",
  textInverse: "#FFFFFF",
  border: "#E7E5DE",
  borderStrong: "#D4D2C9",
  danger: "#DC2626",
  dangerLight: "#FEE2E2",
  success: "#4F7965",
  successLight: "#E7EFEA",
  warning: "#D97706",
  warningLight: "#FEF3C7",
  overlay: "rgba(17, 24, 21, 0.45)",
};

export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 40,
};

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  pill: 999,
};

export const typography = {
  display: { fontSize: 28, fontWeight: "800" as const, letterSpacing: -0.5 },
  title: { fontSize: 22, fontWeight: "700" as const },
  heading: { fontSize: 17, fontWeight: "700" as const },
  subheading: { fontSize: 15, fontWeight: "600" as const },
  body: { fontSize: 15, fontWeight: "400" as const },
  bodyBold: { fontSize: 15, fontWeight: "600" as const },
  caption: { fontSize: 13, fontWeight: "400" as const },
  overline: { fontSize: 11, fontWeight: "700" as const, letterSpacing: 0.6 },
};

export const shadow = {
  card: {
    shadowColor: "#1C2B1E",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  raised: {
    shadowColor: "#1C2B1E",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 6,
  },
};

export interface EventColorToken {
  bg: string;
  fg: string;
}

/// Color coding for academic event categories, keyed by the raw EventType
/// enum string. packages/ui deliberately doesn't depend on
/// @edubell/shared-types (kept decoupled from domain enums), so this is a
/// plain string map — consumers (apps/mobile) index it with their own
/// EventType values and pair it with an icon there.
export const eventTypeColors: Record<string, EventColorToken> = {
  EXAM: { bg: "#FEE2E2", fg: "#DC2626" },
  COMPETITIVE_EXAM: { bg: "#FFE4D5", fg: "#EA580C" },
  OLYMPIAD: { bg: "#F3E8FF", fg: "#9333EA" },
  COMPETITION: { bg: "#FCE7F3", fg: "#DB2777" },
  ASSIGNMENT: { bg: "#DBEAFE", fg: "#2563EB" },
  HOMEWORK: { bg: "#E0F2FE", fg: "#0284C7" },
  PROJECT: { bg: "#CCFBF1", fg: "#0D9488" },
  STUDY_ACTIVITY: { bg: "#FEF9C3", fg: "#B45309" },
  PTM: { bg: "#EDE9FE", fg: "#7C3AED" },
  SCHOOL_EVENT: { bg: "#DCFCE7", fg: "#16A34A" },
  SPORTS: { bg: "#FFEDD5", fg: "#EA580C" },
  FIELD_TRIP: { bg: "#D1FAE5", fg: "#059669" },
  DEADLINE: { bg: "#FEE2E2", fg: "#B91C1C" },
  HOLIDAY: { bg: "#FEF3C7", fg: "#D97706" },
  OTHER_ACADEMIC: { bg: "#F3F4F6", fg: "#4B5563" },
};

export const defaultEventColor: EventColorToken = { bg: "#F3F4F6", fg: "#4B5563" };
