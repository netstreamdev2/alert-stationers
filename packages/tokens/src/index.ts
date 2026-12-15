/**
 * Alert Stationers design tokens: the one list of colours, radii, spacing, type sizes
 * and motion that every app draws from. The web store's CSS variables
 * (apps/web/src/app/globals.css) must carry the same colour values; a test fails if
 * they drift. Provisional until Astra's brand pass, per docs/astra/ASSET-BRIEF.md §2.3.
 */

const light = {
  paper: "#faf7f2",
  surface: "#ffffff",
  ink: "#1f1b1e",
  inkSoft: "#3a3438",
  muted: "#6b6168",
  line: "#e9e2dd",
  lineStrong: "#d6ccc7",

  /** Pink as text or accent on paper. */
  pink: "#b3125f",
  pinkPress: "#940e4e",
  pinkTint: "#fce9f2",
  /** Pink as text on ink surfaces. */
  pinkBright: "#f2559a",
  /** Pink as a filled surface (primary actions). */
  brand: "#b3125f",
  onBrand: "#ffffff",
  /** Exact logo colours. Magenta is decorative only: never text. */
  magenta: "#f805f7",
  orchid: "#a7538e",

  /** Navy: maps (roads, the shopper's position) and cool accents. Never the primary action. */
  navy: "#22304f",

  /** Ink surfaces (hero cards, the tab bar). */
  contrast: "#1f1b1e",
  onContrast: "#faf7f2",
  contrastMuted: "#b9b1b5",

  /** Product tile tints, one per aisle. */
  tintBlush: "#f8e4ec",
  tintSand: "#f3eadf",
  tintSage: "#e5ede3",
  tintSky: "#e3ecf4",
  tintLilac: "#ede5f1",
  tintButter: "#f6f0d9",

  success: "#1e7a4c",
  warning: "#a86200",
  error: "#c8410f",
  chart: "#b3125f",
  device: "#0b0a0b",

  /** Printed paper in illustrations: stays paper-white in both themes. */
  sheet: "#fffdf8",
  onSheet: "#1f1b1e",
} as const;

export type ColorToken = keyof typeof light;
export type Palette = Record<ColorToken, string>;

const dark: Palette = {
  ...light,
  paper: "#151214",
  surface: "#1e1a1d",
  ink: "#f4eff2",
  inkSoft: "#d9d0d5",
  muted: "#b3a9af",
  line: "#352e33",
  lineStrong: "#4a4247",

  pink: "#f2559a",
  pinkPress: "#ff7ab3",
  pinkTint: "#3a1528",
  brand: "#9e1452",
  navy: "#a9b8d8",

  contrast: "#262024",
  onContrast: "#f4eff2",

  tintBlush: "#36202b",
  tintSand: "#2f2821",
  tintSage: "#212a22",
  tintSky: "#1d2630",
  tintLilac: "#2b2331",
  tintButter: "#2e2a1c",

  success: "#4cc38a",
  warning: "#f0a43a",
  error: "#ff7a4d",
  chart: "#e8488f",
};

export const colors: { light: Palette; dark: Palette } = { light, dark };

/** Every aisle has its own tile tint, the same on web and app. */
export const categoryTint = {
  writing: "tintSky",
  "paper-books": "tintSand",
  school: "tintBlush",
  "art-craft": "tintButter",
  "office-filing": "tintSage",
  "gifts-planners": "tintLilac",
} as const satisfies Record<string, ColorToken>;

/** Corner radii in points. */
export const radius = {
  tag: 5,
  field: 14,
  tile: 22,
  card: 26,
  sheet: 32,
  pill: 999,
} as const;

/** Heights and diameters of controls, in points. 44+ keeps every touch target reachable. */
export const control = {
  /** Price pills and filter chips (with hit slop, still 44pt to touch). */
  pill: 36,
  /** Round icon buttons. */
  round: 44,
  /** The notched "+" on product tiles, including its paper ring. */
  notch: 46,
  /** Search field. */
  field: 48,
  /** Primary action buttons. */
  button: 56,
  /** The floating tab bar. */
  tabBar: 68,
  /** The raised scan button in the tab bar. */
  fab: 62,
} as const;

/** Elevation, as CSS box-shadow strings (React Native accepts these too). Mirrors the web --lift. */
export const shadow = {
  light: { lift: "0 20px 44px -20px rgba(31, 27, 30, 0.3)", soft: "0 2px 8px rgba(0, 0, 0, 0.08)" },
  dark: { lift: "0 20px 44px -20px rgba(0, 0, 0, 0.75)", soft: "0 2px 8px rgba(0, 0, 0, 0.4)" },
} as const;

/** Icon sizes in points. */
export const icon = { xs: 16, sm: 18, md: 20, lg: 24, xl: 28 } as const;

/** A 4-point spacing scale (plus a half step for hairline gaps). */
export const space = {
  0: 0,
  half: 2,
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  7: 28,
  8: 32,
  10: 40,
  12: 48,
  16: 64,
} as const;

/**
 * Type sizes in points, with the line height each one sets at. Android cuts off whatever falls
 * outside the line, so the big sizes leave room for the tails of g, p and y (1.26 of the size).
 */
export const type = {
  micro: { size: 10, line: 13 },
  caption: { size: 11, line: 15 },
  small: { size: 12, line: 16 },
  body: { size: 13, line: 18 },
  bodyLg: { size: 14, line: 20 },
  label: { size: 15, line: 20 },
  lead: { size: 16, line: 22 },
  title: { size: 17, line: 22 },
  heading: { size: 22, line: 28 },
  hero: { size: 28, line: 36 },
  display: { size: 48, line: 60 },
} as const;

/** Letter spacing for small-caps labels (em, as a fraction of the font size). */
export const tracking = { label: 0.14 } as const;

/**
 * Motion: brisk and forward, settling with a small overshoot. Bezier control points
 * match the web's --e-snap and --e-glide; springs are the native equivalent.
 */
export const motion = {
  easing: {
    snap: [0.3, 1.35, 0.5, 1],
    glide: [0.22, 1, 0.36, 1],
  },
  duration: { press: 120, quick: 200, base: 300, slow: 450 },
  spring: {
    press: { damping: 18, stiffness: 420, mass: 0.6 },
    settle: { damping: 20, stiffness: 220, mass: 0.9 },
  },
  /** How far a pressed control shrinks. */
  pressScale: 0.94,
} as const;
