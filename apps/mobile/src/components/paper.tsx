/**
 * Stationery textures (ruled lines, graph grid, dot grid), the same as the web's
 * pattern utilities, plus the live deal countdown.
 */
import { countdownParts, formatShortDateSA } from "@alert/core/time";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Circle, Defs, Line, Pattern, Rect } from "react-native-svg";
import { alpha, useColors } from "@/theme";
import { Text, type TextProps } from "./text";

export type PaperKind = "ruled" | "grid" | "dots";

/** The aisle each texture belongs to, as on the web. */
export const aislePattern = {
  writing: "ruled",
  "paper-books": "grid",
  school: "dots",
  "art-craft": "dots",
  "office-filing": "grid",
  "gifts-planners": "ruled",
} as const satisfies Record<string, PaperKind>;

/** Fills its parent with a faint texture. `light` is for ink and pink surfaces. */
export function PaperTexture({
  kind,
  light,
  id,
  width = "100%",
  height = "100%",
}: {
  kind: PaperKind;
  light?: boolean;
  id: string;
  /** Exact size when the parent's size changes after first layout (cards that grow). */
  width?: number | "100%";
  height?: number | "100%";
}) {
  const c = useColors();
  const rule = light ? alpha(c.onBrand, 0.07) : alpha(c.ink, 0.08);
  const size = kind === "ruled" ? 24 : kind === "grid" ? 18 : 14;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" importantForAccessibility="no-hide-descendants">
      <Svg width={width} height={height}>
        <Defs>
          <Pattern id={id} width={size} height={size} patternUnits="userSpaceOnUse">
            {kind === "ruled" ? <Line x1="0" y1={size - 0.5} x2={size} y2={size - 0.5} stroke={rule} strokeWidth={1} /> : null}
            {kind === "grid" ? (
              <>
                <Line x1="0" y1="0.5" x2={size} y2="0.5" stroke={rule} strokeWidth={1} />
                <Line x1="0.5" y1="0" x2="0.5" y2={size} stroke={rule} strokeWidth={1} />
              </>
            ) : null}
            {kind === "dots" ? <Circle cx={size / 2} cy={size / 2} r={1.3} fill={rule} /> : null}
          </Pattern>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

const pad = (n: number) => n.toString().padStart(2, "0");

/** "Ends in 2d 04h 15m", ticking. Screen readers hear the end date instead of a ticking clock. */
export function Countdown({ endsAt, ...text }: { endsAt: string } & TextProps) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, []);

  const parts = countdownParts(Date.parse(endsAt) - now);
  const label = parts ? `Ends ${formatShortDateSA(endsAt)}` : "Deal ended";
  const shown = !parts
    ? "Deal ended"
    : parts.days > 0
      ? `Ends in ${parts.days}d ${pad(parts.hours)}h ${pad(parts.minutes)}m`
      : `Ends in ${pad(parts.hours)}h ${pad(parts.minutes)}m ${pad(parts.seconds)}s`;

  return (
    <Text numeric accessibilityLabel={label} {...text}>
      {shown}
    </Text>
  );
}
