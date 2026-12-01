/**
 * Glass surfaces, used sparingly: floating controls over content (the home header once it
 * scrolls, the product page's buttons and add bar, the tab bar).
 *
 * - iOS 26+: Apple's Liquid Glass (expo-glass-effect).
 * - Android 12+ and older iOS: a real blur of the content behind, tinted light (expo-blur). On
 *   Android the blur needs to know what's behind it, so screens wrap their content in
 *   <GlassScreen> and glass placed outside that content blurs it.
 * - Reduce Transparency on, or nothing to blur: a solid surface. Text on glass always sits on a
 *   tint strong enough to keep its contrast.
 */
import { BlurTargetView, BlurView } from "expo-blur";
import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect";
import { createContext, useContext, useEffect, useRef, useState, type ComponentRef, type ReactNode, type RefObject } from "react";
import { AccessibilityInfo, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { alpha, useColors, useIsDark } from "@/theme";

type Target = RefObject<ComponentRef<typeof View> | null>;
const TargetContext = createContext<Target | null>(null);

const liquid = Platform.OS === "ios" && isLiquidGlassAvailable();

function useReduceTransparency(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    if (Platform.OS !== "ios") return;
    void AccessibilityInfo.isReduceTransparencyEnabled().then(setReduce);
    const sub = AccessibilityInfo.addEventListener("reduceTransparencyChanged", setReduce);
    return () => sub.remove();
  }, []);
  return reduce;
}

/**
 * A screen whose content glass can blur. Put the scrolling content in `children` and the floating
 * glass in `overlay`: glass must sit outside the content it blurs.
 */
export function GlassScreen({ children, overlay, style }: { children: ReactNode; overlay?: ReactNode; style?: StyleProp<ViewStyle> }) {
  const target = useRef<ComponentRef<typeof View>>(null);
  return (
    <TargetContext.Provider value={target}>
      <View style={[styles.fill, style]}>
        <BlurTargetView ref={target} style={styles.fill}>
          {children}
        </BlurTargetView>
        {overlay}
      </View>
    </TargetContext.Provider>
  );
}

export interface GlassProps {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** "paper" for light surfaces over content; "ink" for the dark tab bar. */
  tone?: "paper" | "ink";
  /** Liquid Glass responds to touch (iOS 26). For buttons. */
  interactive?: boolean;
  /**
   * A card inside scrolling content. Android can't blur what it sits inside, so there it becomes
   * a light frosted translucency over the screen's backdrop instead of a near-solid fill.
   */
  inline?: boolean;
}

export function Glass({ children, style, tone = "paper", interactive = false, inline = false }: GlassProps) {
  const c = useColors();
  const dark = useIsDark();
  const reduce = useReduceTransparency();
  const target = useContext(TargetContext);
  const base = tone === "ink" ? c.contrast : c.paper;
  const edge = { borderColor: alpha(tone === "ink" ? c.onContrast : c.surface, tone === "ink" ? 0.12 : 0.6), borderWidth: StyleSheet.hairlineWidth };

  if (reduce) {
    return <View style={[style, { backgroundColor: base }, edge]}>{children}</View>;
  }

  if (liquid) {
    return (
      <GlassView glassEffectStyle="regular" isInteractive={interactive} tintColor={alpha(base, tone === "ink" ? 0.55 : 0.25)} style={style}>
        {children}
      </GlassView>
    );
  }

  if (inline && Platform.OS === "android") {
    return <View style={[style, { backgroundColor: alpha(tone === "ink" ? c.contrast : c.surface, tone === "ink" ? 0.86 : 0.66) }, edge]}>{children}</View>;
  }

  const canBlur = Platform.OS === "ios" || (Platform.OS === "android" && target !== null && !inline);
  if (!canBlur) {
    return <View style={[style, { backgroundColor: alpha(base, tone === "ink" ? 0.96 : 0.92) }, edge]}>{children}</View>;
  }

  return (
    <View style={[style, styles.clip, edge]}>
      <BlurView
        intensity={tone === "ink" ? 50 : 40}
        tint={tone === "ink" || dark ? "dark" : "light"}
        blurMethod="dimezisBlurViewSdk31Plus"
        {...(Platform.OS === "android" && target ? { blurTarget: target } : {})}
        style={StyleSheet.absoluteFill}
      />
      {/* A tint over the blur keeps text on it readable whatever scrolls underneath. */}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: alpha(base, tone === "ink" ? 0.72 : 0.55) }]} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  clip: { overflow: "hidden" },
});
