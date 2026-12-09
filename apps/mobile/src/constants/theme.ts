export const THEME = {
  colors: {
    // Core backgrounds (Dark Charcoal)
    bgPrimary: "#0D1110",
    bgSurface: "#151C1A",
    bgElevated: "#1C2623",
    bgFeltDeep: "#0B3D26",
    bgFeltMid: "#115C3A",
    bgFeltLight: "#167A4D",

    // Borders
    borderSubtle: "#25332E",
    borderStrong: "#354B43",

    // Typography
    textPrimary: "#F5FAF7",
    textSecondary: "#A3B6AE",
    textMuted: "#6F857C",
    textOnNeon: "#07160F",

    // Accents & Semantic
    neonGreen: "#22FF88",
    neonGreenDim: "rgba(34, 255, 136, 0.14)",
    warningAmber: "#F59E0B",
    warningBg: "rgba(245, 158, 11, 0.14)",
    errorRed: "#EF4444",
    errorBg: "rgba(239, 68, 68, 0.14)",
    infoBlue: "#38BDF8",
    infoBg: "rgba(56, 189, 248, 0.14)",

    // Trajectory semantics (Section 6 / Phase 9)
    trajectoryCue: "#FFFFFF",
    trajectoryObject: "#FB923C",
    landingZone: "#22FF88",
    collisionWarning: "#EF4444",
    alternativeShot: "#38BDF8",
  },
  spacing: {
    xs: 4,
    sm: 8,
    md: 12,
    lg: 16,
    xl: 20,
    xxl: 24,
    xxxl: 32,
  },
  radius: {
    sm: 8,
    md: 12,
    lg: 16,
    xl: 22,
    full: 9999,
  },
  typography: {
    hero: { fontSize: 28, fontWeight: "700" as const, letterSpacing: -0.4 },
    title: { fontSize: 20, fontWeight: "700" as const, letterSpacing: -0.2 },
    subtitle: { fontSize: 16, fontWeight: "600" as const },
    body: { fontSize: 14, fontWeight: "400" as const, lineHeight: 20 },
    caption: { fontSize: 12, fontWeight: "500" as const, lineHeight: 16 },
    mono: { fontSize: 12, fontWeight: "600" as const, fontVariant: ["tabular-nums" as const] },
  },
} as const;

export type AppTheme = typeof THEME;
