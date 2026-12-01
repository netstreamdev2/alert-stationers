import { Text as RNText, type TextProps as RNTextProps } from "react-native";
import { displayTracking, font, type, useColors, type FontWeight, type Palette } from "@/theme";

export type TextProps = RNTextProps & {
  size?: keyof typeof type;
  weight?: FontWeight;
  color?: keyof Palette;
  /** Fraunces italic, for short accent phrases only. */
  accent?: boolean;
  /** Tight display tracking for headings. */
  display?: boolean;
  /** Tabular figures, for prices and counts. */
  numeric?: boolean;
  uppercase?: boolean;
  /** Letter spacing as a fraction of the font size (e.g. tracking.label). */
  trackingEm?: number;
  align?: "left" | "center" | "right";
  strike?: boolean;
};

/** The only text component. Sizes, weights and colours all come from the tokens. */
export function Text({
  size = "body",
  weight = "regular",
  color = "ink",
  accent,
  display,
  numeric,
  uppercase,
  trackingEm,
  align,
  strike,
  style,
  maxFontSizeMultiplier = 2,
  ...rest
}: TextProps) {
  const c = useColors();
  const { size: fontSize, line } = type[size];
  const letterSpacing = trackingEm !== undefined ? trackingEm * fontSize : display ? displayTracking * fontSize : undefined;
  return (
    <RNText
      maxFontSizeMultiplier={maxFontSizeMultiplier}
      style={[
        {
          fontFamily: accent ? font.accent : font[weight],
          fontSize,
          lineHeight: line,
          color: c[color],
          ...(letterSpacing !== undefined ? { letterSpacing } : {}),
          ...(numeric ? { fontVariant: ["tabular-nums" as const] } : {}),
          ...(uppercase ? { textTransform: "uppercase" as const } : {}),
          ...(align ? { textAlign: align } : {}),
          ...(strike ? { textDecorationLine: "line-through" as const } : {}),
        },
        style,
      ]}
      {...rest}
    />
  );
}
