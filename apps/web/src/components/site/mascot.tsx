import { cn } from "@/lib/cn";

/*
 * Colours: only tokens that stay the same in light and dark mode (--sheet, --on-sheet,
 * --pink-bright), mixed for shading, plus a little --warning for the wood grain. The mascot
 * looks the same on any surface, like a toy on a shelf.
 */
const mix = (a: string, pct: number, b: string) => `color-mix(in oklab, var(${a}) ${pct}%, var(${b}))`;
const C = {
  ink: "var(--on-sheet)",
  white: "var(--sheet)",
  pink: "var(--pink-bright)",
  pinkDeep: mix("--pink-bright", 42, "--on-sheet"),
  pinkMid: mix("--pink-bright", 62, "--on-sheet"),
  pinkLight: mix("--pink-bright", 80, "--on-sheet"),
  eraserTop: mix("--pink-bright", 30, "--sheet"),
  eraserBottom: mix("--pink-bright", 58, "--sheet"),
  metalDark: mix("--on-sheet", 52, "--sheet"),
  metalMid: mix("--on-sheet", 22, "--sheet"),
  woodLight: mix("--sheet", 84, "--warning"),
  woodDark: mix("--sheet", 62, "--warning"),
  shade: mix("--sheet", 80, "--on-sheet"),
};

/**
 * The pencil mascot (interim, drawn in-house at the user's request; Astra's version replaces it,
 * see docs/astra/ASSET-BRIEF.md §7.3). Modelled like a 3D toy: three shaded faces on the hexagonal
 * body, a sharpened point on top, a metal collar and a rubbery eraser at the bottom that the legs
 * come out of (nothing hangs between them), no outlines.
 * Waves when its `group` is hovered; still under reduce-motion. Give each copy on a page its own `name`.
 */
export function PencilMascot({ className, name = "pencil-mascot" }: { className?: string; /** Unique per copy on a page (gradient ids). */ name?: string }) {
  const id = (part: string) => `${name}-${part}`;
  const url = (part: string) => `url(#${id(part)})`;

  return (
    <svg viewBox="0 0 220 260" aria-hidden="true" className={cn("overflow-visible", className)}>
      <defs>
        <linearGradient id={id("left")} x1="0" x2="1">
          <stop offset="0" stopColor={C.pinkDeep} />
          <stop offset="1" stopColor={mix("--pink-bright", 50, "--on-sheet")} />
        </linearGradient>
        <linearGradient id={id("mid")} x1="0" x2="1">
          <stop offset="0" stopColor={C.pinkMid} />
          <stop offset="1" stopColor={mix("--pink-bright", 72, "--on-sheet")} />
        </linearGradient>
        <linearGradient id={id("right")} x1="0" x2="1">
          <stop offset="0" stopColor={C.pinkLight} />
          <stop offset="1" stopColor={mix("--pink-bright", 90, "--on-sheet")} />
        </linearGradient>
        <linearGradient id={id("fall")} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={C.white} stopOpacity="0.14" />
          <stop offset="0.45" stopColor={C.white} stopOpacity="0" />
          <stop offset="1" stopColor={C.ink} stopOpacity="0.22" />
        </linearGradient>
        <linearGradient id={id("eraser")} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={C.eraserTop} />
          <stop offset="1" stopColor={C.eraserBottom} />
        </linearGradient>
        <linearGradient id={id("round")} x1="0" x2="1">
          <stop offset="0" stopColor={C.ink} stopOpacity="0.22" />
          <stop offset="0.3" stopColor={C.ink} stopOpacity="0" />
          <stop offset="0.75" stopColor={C.ink} stopOpacity="0" />
          <stop offset="1" stopColor={C.ink} stopOpacity="0.16" />
        </linearGradient>
        <linearGradient id={id("metal")} x1="0" x2="1">
          <stop offset="0" stopColor={C.metalDark} />
          <stop offset="0.32" stopColor={C.metalMid} />
          <stop offset="0.5" stopColor={C.white} />
          <stop offset="0.7" stopColor={C.metalMid} />
          <stop offset="1" stopColor={C.metalDark} />
        </linearGradient>
        <linearGradient id={id("wood")} x1="0" x2="1">
          <stop offset="0" stopColor={C.woodDark} />
          <stop offset="0.45" stopColor={C.woodLight} />
          <stop offset="1" stopColor={C.woodDark} />
        </linearGradient>
        <linearGradient id={id("lead")} x1="0" x2="1">
          <stop offset="0" stopColor={C.ink} />
          <stop offset="0.42" stopColor={mix("--on-sheet", 62, "--sheet")} />
          <stop offset="1" stopColor={C.ink} />
        </linearGradient>
        <radialGradient id={id("glove")} cx="0.35" cy="0.3" r="0.8">
          <stop offset="0" stopColor={C.white} />
          <stop offset="1" stopColor={C.shade} />
        </radialGradient>
        <radialGradient id={id("eye")} cx="0.4" cy="0.35" r="0.75">
          <stop offset="0" stopColor={C.white} />
          <stop offset="1" stopColor={mix("--sheet", 88, "--on-sheet")} />
        </radialGradient>
        <linearGradient id={id("limb")} x1="0" x2="1">
          <stop offset="0" stopColor={mix("--on-sheet", 70, "--sheet")} />
          <stop offset="1" stopColor={C.ink} />
        </linearGradient>
        <clipPath id={id("cone")}>
          <path d="M76 66 H144 L110 8 Z" />
        </clipPath>
        <clipPath id={id("mouth")}>
          <path d="M99 116 C102 128 118 128 121 116 Z" />
        </clipPath>
        <filter id={id("soft")} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="3.5" />
        </filter>
        <filter id={id("blush")} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="1.6" />
        </filter>
      </defs>

      {/* Contact shadow on the ground */}
      <ellipse cx="110" cy="252" rx="58" ry="6.5" fill={C.ink} opacity="0.2" filter={url("soft")} />

      {/* Tip up, eraser down: the legs come out of the eraser's corners, with nothing between them. */}
      <g transform="rotate(-5 110 250)">
        {/* Legs and sneakers */}
        <g fill="none" stroke={url("limb")} strokeWidth="7.5" strokeLinecap="round">
          <path d="M92 216 C90 225 88 232 86 238" />
          <path d="M128 216 C130 225 132 232 134 238" />
        </g>
        <path d="M64 245 C62 234 72 229 84 230 C95 231 103 237 103 244 Z" fill={url("glove")} />
        <rect x="61" y="242" width="44" height="7" rx="3.5" fill={C.pink} />
        <path d="M156 245 C158 234 148 229 136 230 C125 231 117 237 117 244 Z" fill={url("glove")} />
        <rect x="115" y="242" width="44" height="7" rx="3.5" fill={C.pink} />

        {/* Arm on the hip, behind the body */}
        <path d="M140 118 C160 122 166 138 152 148" fill="none" stroke={url("limb")} strokeWidth="7.5" strokeLinecap="round" />
        <circle cx="150" cy="149" r="9.5" fill={url("glove")} />

        {/* Waving arm */}
        <g className="mascot-arm origin-[80px_118px] transition-transform duration-300 ease-snap group-hover:-rotate-[16deg] motion-reduce:transition-none">
          <path d="M80 118 C62 112 52 96 50 78" fill="none" stroke={url("limb")} strokeWidth="7.5" strokeLinecap="round" />
          <circle cx="49" cy="68" r="12" fill={url("glove")} />
          <ellipse cx="60" cy="72" rx="4.5" ry="6" transform="rotate(35 60 72)" fill={url("glove")} />
          <g stroke={C.ink} strokeOpacity="0.45" strokeWidth="3" strokeLinecap="round">
            <path d="M30 56 L23 51" />
            <path d="M34 45 L30 37" />
            <path d="M45 42 L45 33" />
          </g>
        </g>

        {/* Eraser at the bottom, rounded where it meets the floor */}
        <rect x="78" y="186" width="64" height="36" rx="15" fill={url("eraser")} />
        <rect x="78" y="186" width="64" height="36" rx="15" fill={url("round")} />
        <ellipse cx="98" cy="204" rx="9" ry="3.5" fill={C.white} opacity="0.5" />

        {/* Metal collar with two ridges */}
        <rect x="73" y="164" width="74" height="27" rx="5" fill={url("metal")} />
        <g strokeLinecap="round">
          <path d="M75 173 H145 M75 182 H145" stroke={C.metalDark} strokeWidth="2.5" />
          <path d="M75 175.5 H145 M75 184.5 H145" stroke={C.white} strokeWidth="1.4" opacity="0.9" />
        </g>

        {/* Hexagonal body: three faces, then light falling from above */}
        <rect x="76" y="60" width="17" height="105" fill={url("left")} />
        <rect x="93" y="60" width="35" height="105" fill={url("mid")} />
        <rect x="128" y="60" width="16" height="105" fill={url("right")} />
        <rect x="76" y="60" width="68" height="105" fill={url("fall")} />
        <rect x="134" y="70" width="4" height="88" rx="2" fill={C.white} opacity="0.4" />
        <rect x="76" y="160" width="68" height="4" fill={C.ink} opacity="0.18" />

        {/* The sharpened end on top: wood, the painted edge reaching up into it, the graphite point */}
        <g clipPath={url("cone")}>
          <rect x="70" y="4" width="80" height="64" fill={url("wood")} />
          <path d="M70 68 H150 V62 Q142.5 51 135 62 Q127.5 51 120 62 Q112.5 51 105 62 Q97.5 51 90 62 Q82.5 51 75 62 Q72 57 70 60 Z" fill={url("mid")} />
          <rect x="70" y="0" width="80" height="25" fill={url("lead")} />
          <ellipse cx="106" cy="19" rx="2" ry="3.5" fill={C.white} opacity="0.5" />
        </g>

        {/* Face */}
        <path d="M89 86 C93 82 100 81 105 83" fill="none" stroke={C.ink} strokeWidth="3.5" strokeLinecap="round" />
        <path d="M115 83 C120 81 127 82 131 86" fill="none" stroke={C.ink} strokeWidth="3.5" strokeLinecap="round" />
        <ellipse cx="98" cy="100" rx="9" ry="11" fill={url("eye")} />
        <ellipse cx="122" cy="100" rx="9" ry="11" fill={url("eye")} />
        <ellipse cx="99.5" cy="102" rx="5.5" ry="7" fill={C.ink} />
        <ellipse cx="123.5" cy="102" rx="5.5" ry="7" fill={C.ink} />
        <circle cx="101.5" cy="98.5" r="2.4" fill={C.white} />
        <circle cx="125.5" cy="98.5" r="2.4" fill={C.white} />
        <circle cx="97.8" cy="105" r="1.1" fill={C.white} />
        <circle cx="121.8" cy="105" r="1.1" fill={C.white} />
        <ellipse cx="87" cy="117" rx="7" ry="4.5" fill={C.pink} opacity="0.7" filter={url("blush")} />
        <ellipse cx="133" cy="117" rx="7" ry="4.5" fill={C.pink} opacity="0.7" filter={url("blush")} />
        <path d="M99 116 C102 128 118 128 121 116 Z" fill={C.ink} />
        <g clipPath={url("mouth")}>
          <ellipse cx="110" cy="126" rx="7" ry="5" fill={C.pink} />
          <rect x="99" y="115" width="22" height="3.2" fill={C.white} opacity="0.95" />
        </g>
      </g>
    </svg>
  );
}
