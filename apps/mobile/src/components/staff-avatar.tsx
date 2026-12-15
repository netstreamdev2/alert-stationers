/**
 * INTERIM staff characters: stationery with a face, one per person on the handheld. Drawn on a
 * 64 grid in the app's own colours. Astra's set replaces them one-for-one by name (docs/astra).
 */
import type { ReactNode } from "react";
import Svg, { Circle, G, Path, Rect } from "react-native-svg";
import type { Avatar } from "@/lib/handheld";
import { useColors } from "@/theme";

export const AVATAR_NAMES: Record<Avatar, string> = {
  pencil: "Pencil",
  paper: "Paper",
  pin: "Push pin",
  eraser: "Eraser",
  notebook: "Notebook",
  tape: "Tape",
};

/** Two eyes, a smile and a blush, centred on (x, y). */
function Face({ x, y, ink, blush }: { x: number; y: number; ink: string; blush: string }) {
  return (
    <G>
      <Circle cx={x - 5} cy={y} r={1.9} fill={ink} />
      <Circle cx={x + 5} cy={y} r={1.9} fill={ink} />
      <Circle cx={x - 8.5} cy={y + 4} r={2} fill={blush} opacity={0.45} />
      <Circle cx={x + 8.5} cy={y + 4} r={2} fill={blush} opacity={0.45} />
      <Path d={`M${x - 3.4} ${y + 4}c1.6 2.6 5.2 2.6 6.8 0`} stroke={ink} strokeWidth={1.9} strokeLinecap="round" fill="none" />
    </G>
  );
}

export function StaffAvatar({ avatar, size }: { avatar: Avatar; size: number }) {
  const c = useColors();
  const line = { stroke: c.ink, strokeWidth: 2, strokeLinejoin: "round", strokeLinecap: "round" } as const;
  const face = (x: number, y: number) => <Face x={x} y={y} ink={c.ink} blush={c.pinkBright} />;
  const drawings: Record<Avatar, ReactNode> = {
    pencil: (
      <G rotation={8} origin="32, 32">
        <Path d="M22 12a4 4 0 0 1 4-4h12a4 4 0 0 1 4 4v5H22v-5Z" fill={c.pinkBright} {...line} />
        <Path d="M22 17h20v5H22z" fill={c.lineStrong} {...line} />
        <Path d="M22 22h20v22H22z" fill={c.tintButter} {...line} />
        <Path d="M22 44h20L32 59 22 44Z" fill={c.tintSand} {...line} />
        <Path d="m28.7 54 3.3 5 3.3-5Z" fill={c.ink} {...line} />
        {face(32, 30)}
      </G>
    ),
    paper: (
      <G rotation={-5} origin="32, 32">
        <Path d="M14 10a3 3 0 0 1 3-3h21l12 12v35a3 3 0 0 1-3 3H17a3 3 0 0 1-3-3V10Z" fill={c.surface} {...line} />
        <Path d="M38 7v9a3 3 0 0 0 3 3h9" fill={c.tintSky} {...line} />
        <Path d="M21 44h22M21 50h14" stroke={c.tintSky} strokeWidth={3} strokeLinecap="round" />
        {face(32, 29)}
      </G>
    ),
    pin: (
      <G rotation={14} origin="32, 32">
        <Path d="M32 45v15" {...line} />
        <Path d="M24 29h16l5 12a3 3 0 0 1-2.8 4H21.8a3 3 0 0 1-2.8-4l5-12Z" fill={c.brand} {...line} />
        <Circle cx={32} cy={19} r={14} fill={c.tintBlush} {...line} />
        {face(32, 18)}
      </G>
    ),
    eraser: (
      <G rotation={-8} origin="32, 32">
        <Rect x={9} y={18} width={46} height={29} rx={6} fill={c.tintBlush} {...line} />
        <Path d="M39 18h10a6 6 0 0 1 6 6v17a6 6 0 0 1-6 6H39V18Z" fill={c.navy} {...line} />
        {face(24, 30)}
      </G>
    ),
    notebook: (
      <G rotation={5} origin="32, 32">
        <Rect x={14} y={8} width={38} height={48} rx={5} fill={c.tintSage} {...line} />
        <Path d="M23 8v48" {...line} />
        <Path d="M10 17h8M10 27h8M10 37h8M10 47h8" {...line} />
        {face(38, 30)}
      </G>
    ),
    tape: (
      <G>
        <Path d="M32 54h22l3-5-3-3H40" fill={c.tintLilac} {...line} />
        <Circle cx={30} cy={31} r={23} fill={c.tintLilac} {...line} />
        <Circle cx={30} cy={31} r={14.5} fill={c.surface} {...line} />
        {face(30, 29)}
      </G>
    ),
  };
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" fill="none" accessible={false} importantForAccessibility="no-hide-descendants">
      {drawings[avatar]}
    </Svg>
  );
}
