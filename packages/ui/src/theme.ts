/// Design tokens matching the EduBell logo (yellow bell + green graduation
/// cap on a warm cream background). Brand colors (primary green, accentYellow)
/// drive actions/highlights; content screens stay on a neutral white/cream
/// background so dense lists and forms stay readable — the brand palette is
/// an accent, not a wash over every screen.
export const colors = {
  background: "#FFFFFF",
  surface: "#FFF8E1",
  primary: "#2E7D32",
  primaryText: "#FFFFFF",
  accentYellow: "#FFC531",
  brandBackground: "#FDE9A0",
  text: "#1C2B1E",
  textMuted: "#6B7280",
  border: "#E5E7EB",
  danger: "#DC2626",
  success: "#2E7D32",
  warning: "#F59E0B",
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
