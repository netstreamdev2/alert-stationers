/**
 * The app's view of the shared design tokens. Components take every colour, size,
 * radius and motion value from here, never as literals.
 */
import { categoryTint, colors, control, icon, motion, radius, shadow, space, tracking, type, type Palette } from "@alert/tokens";
import { useColorScheme } from "react-native";

export { categoryTint, control, icon, motion, radius, space, tracking, type };
export type { Palette };

/**
 * Font families, one per weight. Android ignores fontWeight for custom fonts, so the
 * weight is picked by family name. Plus Jakarta Sans for UI and headings; Fraunces
 * italic only for short accent phrases.
 */
export const font = {
  regular: "PlusJakartaSans_400Regular",
  medium: "PlusJakartaSans_500Medium",
  semibold: "PlusJakartaSans_600SemiBold",
  bold: "PlusJakartaSans_700Bold",
  extrabold: "PlusJakartaSans_800ExtraBold",
  extraboldItalic: "PlusJakartaSans_800ExtraBold_Italic",
  accent: "Fraunces_500Medium_Italic",
} as const;
export type FontWeight = Exclude<keyof typeof font, "accent" | "extraboldItalic">;

/** Display headings sit tighter, like the web's `type-display` (−0.035em). */
export const displayTracking = -0.035;

export function useColors(): Palette {
  return useColorScheme() === "dark" ? colors.dark : colors.light;
}

/** The elevation set for the current colour scheme. */
export function useShadow() {
  return useColorScheme() === "dark" ? shadow.dark : shadow.light;
}

export function useIsDark(): boolean {
  return useColorScheme() === "dark";
}

/** A token colour at an opacity, e.g. ink at 88% for the tab bar. */
export function alpha(hex: string, opacity: number): string {
  const value = Math.round(Math.min(1, Math.max(0, opacity)) * 255)
    .toString(16)
    .padStart(2, "0");
  return `${hex}${value}`;
}
