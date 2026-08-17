/// Minimal design tokens shared across mobile screens. Kept intentionally small in
/// Part 1 — expand alongside real screens rather than speculatively up front.
export const colors = {
  background: "#FFFFFF",
  surface: "#F5F6FA",
  primary: "#2F6FED",
  primaryText: "#FFFFFF",
  text: "#1A1D29",
  textMuted: "#6B7280",
  border: "#E5E7EB",
  danger: "#DC2626",
  success: "#16A34A",
  warning: "#D97706",
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
};

export const typography = {
  title: { fontSize: 22, fontWeight: "700" as const },
  heading: { fontSize: 18, fontWeight: "600" as const },
  body: { fontSize: 15, fontWeight: "400" as const },
  caption: { fontSize: 12, fontWeight: "400" as const },
};
