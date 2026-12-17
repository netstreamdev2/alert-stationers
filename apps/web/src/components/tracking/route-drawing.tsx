"use client";

import { pointAlong, ROUTE_NARROW, ROUTE_WIDE, STAGE_STOPS, type RouteLine, type TrackingView } from "@alert/core/tracking";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";

const DRAW_MS = 1700;
const REDUCED = "(prefers-reduced-motion: reduce)";
/** Sets off gently, arrives gently. */
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/**
 * How much of the line is drawn right now. The page opens with it drawn to the stage before, then
 * the pencil carries on to where the parcel is; an update while the page is open moves it again.
 */
function useDrawing(target: number, before: number): { drawn: number; moving: boolean } {
  const [drawn, setDrawn] = useState(before);
  const now = useRef(before);
  useEffect(() => {
    const from = now.current;
    const still = window.matchMedia(REDUCED).matches;
    let start: number | undefined;
    let frame = requestAnimationFrame(function step(time: number) {
      start ??= time;
      const t = still ? 1 : Math.min(1, (time - start) / DRAW_MS);
      now.current = from + (target - from) * ease(t);
      setDrawn(now.current);
      if (t < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return { drawn, moving: drawn !== target };
}

/**
 * The parcel's route, drawn by a pencil: solid where it has been, dashed where it's going. The same
 * line as the app's. Decorative: the page says the same in words.
 */
export function RouteDrawing({ drawn: target, before, tone }: { drawn: number; before: number; tone: TrackingView["tone"] }) {
  const { drawn, moving } = useDrawing(target, before);
  const props = { drawn, moving, arrived: tone === "done" && !moving, worried: tone === "held" && !moving };
  return (
    <>
      <Line line={ROUTE_NARROW} scale={1.12} {...props} className="sm:hidden" />
      <Line line={ROUTE_WIDE} scale={1.7} {...props} className="hidden sm:block" />
    </>
  );
}

function Line({ line, scale, drawn, moving, arrived, worried, className }: { line: RouteLine; scale: number; drawn: number; moving: boolean; arrived: boolean; worried: boolean; className: string }) {
  const tip = pointAlong(line, drawn);
  const width = 4.5 * scale;
  return (
    <svg viewBox={`0 0 ${line.width} ${line.height}`} aria-hidden="true" className={cn("block h-auto w-full overflow-visible", className)} fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d={line.d} className="stroke-ink/30" strokeWidth={width * 0.5} strokeDasharray={`0.1 ${width * 2.2}`} />
      <path d={line.d} className="stroke-pink" strokeWidth={width} strokeDasharray={`${drawn * line.length} ${line.length * 2}`} />
      {STAGE_STOPS.map((stop) => {
        const p = pointAlong(line, stop);
        const reached = drawn >= stop;
        return (
          <circle
            key={stop}
            cx={p.x}
            cy={p.y}
            r={(stop === 1 ? 7.5 : 5.5) * scale}
            strokeWidth={2.5 * scale}
            className={cn("transition-[fill,stroke] duration-300", reached ? "fill-pink stroke-paper" : "fill-paper stroke-ink/45")}
          />
        );
      })}
      {arrived ? <Tick x={line.xs.at(-1)!} y={line.ys.at(-1)!} scale={scale} /> : null}
      <g transform={`translate(${tip.x} ${tip.y}) scale(${scale})`}>
        <g className={cn(moving && "pencil-writing", arrived && "pencil-rests")}>
          <Pencil worried={worried} />
        </g>
      </g>
    </svg>
  );
}

/** A marker's tick over the door, once it's there. */
function Tick({ x, y, scale }: { x: number; y: number; scale: number }) {
  return (
    <path
      d={`M${x - 15 * scale} ${y - 24 * scale}l${9 * scale} ${10 * scale}l${19 * scale} ${-25 * scale}`}
      pathLength={1}
      className="tick-drawn stroke-success"
      strokeWidth={5.5 * scale}
    />
  );
}

/**
 * INTERIM: the app's pencil character (components/staff-avatar.tsx), here holding its point at
 * (0, 0) and leaning the way a hand would. Astra's version replaces both (docs/astra).
 */
function Pencil({ worried }: { worried: boolean }) {
  return (
    <g transform="rotate(30) translate(-32 -59)" className="stroke-ink" strokeWidth={2}>
      <path d="M22 12a4 4 0 0 1 4-4h12a4 4 0 0 1 4 4v5H22v-5Z" className="fill-pink-bright" />
      <path d="M22 17h20v5H22z" className="fill-line-strong" />
      <path d="M22 22h20v22H22z" className="fill-tint-butter" />
      <path d="M22 44h20L32 59 22 44Z" className="fill-tint-sand" />
      <path d="m28.7 54 3.3 5 3.3-5Z" className="fill-pink" />
      <circle cx={27} cy={30} r={1.9} className="fill-ink stroke-none" />
      <circle cx={37} cy={30} r={1.9} className="fill-ink stroke-none" />
      <circle cx={23.5} cy={34} r={2} className="fill-pink-bright stroke-none" opacity={0.45} />
      <circle cx={40.5} cy={34} r={2} className="fill-pink-bright stroke-none" opacity={0.45} />
      <path d={worried ? "M28.9 36.6c1.6-2.2 4.6-2.2 6.2 0" : "M28.6 34c1.6 2.6 5.2 2.6 6.8 0"} strokeWidth={1.9} />
    </g>
  );
}
