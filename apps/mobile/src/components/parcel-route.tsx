import { ROUTE_NARROW, ROUTE_WIDE, STAGE_STOPS, type TrackingView } from "@alert/core/tracking";
import { useEffect, useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import Svg, { Circle, G, Path } from "react-native-svg";
import { scheduleOnRN } from "react-native-worklets";
import { motion, useColors } from "@/theme";

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

const DRAW_MS = 1700;
/** Let the screen finish sliding in first, so nobody misses the pencil setting off. */
const SETTLE_IN_MS = 350;
/** Tablets get the wide line. */
const WIDE_FROM = 600;

/** The pencil's own picture: a box with its point at (POINT.x, POINT.y). */
const PENCIL = { x: 6, y: 54, width: 46, height: 60 };

/**
 * The parcel's route, drawn by a pencil: solid where it has been, dotted where it's going. The same
 * line as the web page's (@alert/core/tracking). Decorative: the screen says the same in words.
 */
export function ParcelRoute({ view }: { view: Pick<TrackingView, "drawn" | "drawnBefore" | "tone"> }) {
  const c = useColors();
  const still = useReducedMotion();
  const { width } = useWindowDimensions();
  const wide = width >= WIDE_FROM;
  const line = wide ? ROUTE_WIDE : ROUTE_NARROW;
  const scale = wide ? 1.7 : 1.12;
  const k = width / line.width;
  const stroke = 4.5 * scale;

  // Opens drawn to the stage before, then carries on to where the parcel is. An update while the
  // screen is open moves it again.
  const drawn = useSharedValue(view.drawnBefore);
  const wobble = useSharedValue(0);
  const rest = useSharedValue(0);
  const [settledAt, setSettledAt] = useState<number | null>(null);
  const settled = settledAt === view.drawn;
  const arrived = settled && view.tone === "done";

  useEffect(() => {
    const target = view.drawn;
    if (still) {
      drawn.set(target);
      const now = setTimeout(() => setSettledAt(target), 0);
      return () => clearTimeout(now);
    }
    wobble.set(withDelay(SETTLE_IN_MS, withRepeat(withSequence(withTiming(4, { duration: 140 }), withTiming(-3, { duration: 140 })), -1, true)));
    drawn.set(
      withDelay(
        SETTLE_IN_MS,
        withTiming(target, { duration: DRAW_MS, easing: Easing.inOut(Easing.cubic) }, (finished) => {
          if (!finished) return;
          wobble.set(withTiming(0, { duration: motion.duration.quick }));
          scheduleOnRN(setSettledAt, target);
        }),
      ),
    );
    return () => cancelAnimation(wobble);
  }, [view.drawn, still, drawn, wobble]);

  useEffect(() => {
    rest.set(still ? Number(arrived) : withSpring(Number(arrived), motion.spring.settle));
  }, [arrived, still, rest]);

  const inked = useAnimatedProps(() => ({ strokeDashoffset: line.length * (1 - drawn.get()) }));
  const { xs, ys } = line;
  const steps = xs.map((_, i) => i / (xs.length - 1));
  const s = scale * k;
  const hand = useAnimatedStyle(() => {
    const t = drawn.get();
    const r = rest.get();
    return {
      transform: [
        { translateX: interpolate(t, steps, xs) * k - PENCIL.x * s - 30 * s * r },
        { translateY: interpolate(t, steps, ys) * k - PENCIL.y * s + 60 * s * r },
        { rotate: `${wobble.get() + 26 * r}deg` },
      ],
    };
  });

  return (
    <View style={{ width, height: line.height * k }} pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants">
      <Svg width={width} height={line.height * k} viewBox={`0 0 ${line.width} ${line.height}`} fill="none" strokeLinecap="round" strokeLinejoin="round">
        <Path d={line.d} stroke={c.ink} strokeOpacity={0.3} strokeWidth={stroke / 2} strokeDasharray={[0.1, stroke * 2.2]} />
        <AnimatedPath d={line.d} stroke={c.pink} strokeWidth={stroke} strokeDasharray={[line.length, line.length * 2]} animatedProps={inked} />
        {STAGE_STOPS.map((stop) => {
          const at = Math.round(stop * (xs.length - 1));
          return <Stop key={stop} stop={stop} drawn={drawn} x={xs[at]!} y={ys[at]!} r={(stop === 1 ? 7.5 : 5.5) * scale} ring={2.5 * scale} />;
        })}
        {arrived ? <Tick x={xs.at(-1)!} y={ys.at(-1)!} scale={scale} still={still} /> : null}
      </Svg>
      <Animated.View style={[styles.pencil, { transformOrigin: [PENCIL.x * s, PENCIL.y * s, 0] }, hand]}>
        <Pencil size={s} worried={settled && view.tone === "held"} />
      </Animated.View>
    </View>
  );
}

/** A stop on the way: an open ring until the line gets there. */
function Stop({ stop, drawn, x, y, r, ring }: { stop: number; drawn: SharedValue<number>; x: number; y: number; r: number; ring: number }) {
  const c = useColors();
  const reached = useAnimatedProps(() => ({ opacity: drawn.get() >= stop ? 1 : 0 }));
  return (
    <>
      <Circle cx={x} cy={y} r={r} fill={c.paper} stroke={c.muted} strokeWidth={ring} />
      <AnimatedCircle cx={x} cy={y} r={r} fill={c.pink} stroke={c.paper} strokeWidth={ring} animatedProps={reached} />
    </>
  );
}

/** A marker's tick over the door, once it's there. */
function Tick({ x, y, scale, still }: { x: number; y: number; scale: number; still: boolean }) {
  const c = useColors();
  const length = 46 * scale;
  const drawn = useSharedValue(still ? 1 : 0);
  useEffect(() => {
    drawn.set(withTiming(1, { duration: motion.duration.slow, easing: Easing.bezier(...motion.easing.glide) }));
  }, [drawn]);
  const marked = useAnimatedProps(() => ({ strokeDashoffset: length * (1 - drawn.get()), opacity: drawn.get() > 0 ? 1 : 0 }));
  return (
    <AnimatedPath
      d={`M${x - 15 * scale} ${y - 24 * scale}l${9 * scale} ${10 * scale}l${19 * scale} ${-25 * scale}`}
      stroke={c.success}
      strokeWidth={5.5 * scale}
      strokeDasharray={[length, length * 2]}
      animatedProps={marked}
    />
  );
}

/** INTERIM: the staff pencil (components/staff-avatar.tsx), leaning as if held. Astra's version replaces both. */
function Pencil({ size, worried }: { size: number; worried: boolean }) {
  const c = useColors();
  const line = { stroke: c.ink, strokeWidth: 2, strokeLinejoin: "round", strokeLinecap: "round" } as const;
  return (
    <Svg width={PENCIL.width * size} height={PENCIL.height * size} viewBox={`${-PENCIL.x} ${-PENCIL.y} ${PENCIL.width} ${PENCIL.height}`} fill="none">
      <G transform="rotate(30) translate(-32 -59)">
        <Path d="M22 12a4 4 0 0 1 4-4h12a4 4 0 0 1 4 4v5H22v-5Z" fill={c.pinkBright} {...line} />
        <Path d="M22 17h20v5H22z" fill={c.lineStrong} {...line} />
        <Path d="M22 22h20v22H22z" fill={c.tintButter} {...line} />
        <Path d="M22 44h20L32 59 22 44Z" fill={c.tintSand} {...line} />
        <Path d="m28.7 54 3.3 5 3.3-5Z" fill={c.pink} {...line} />
        <Circle cx={27} cy={30} r={1.9} fill={c.ink} />
        <Circle cx={37} cy={30} r={1.9} fill={c.ink} />
        <Circle cx={23.5} cy={34} r={2} fill={c.pinkBright} opacity={0.45} />
        <Circle cx={40.5} cy={34} r={2} fill={c.pinkBright} opacity={0.45} />
        <Path d={worried ? "M28.9 36.6c1.6-2.2 4.6-2.2 6.2 0" : "M28.6 34c1.6 2.6 5.2 2.6 6.8 0"} {...line} strokeWidth={1.9} />
      </G>
    </Svg>
  );
}

const styles = StyleSheet.create({
  pencil: { position: "absolute", left: 0, top: 0 },
});
