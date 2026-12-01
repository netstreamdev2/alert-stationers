import type { BottomTabBarProps } from "expo-router/js-tabs";
import { router } from "expo-router";
import type { ComponentType } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, withSpring, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { alpha, control, icon, motion, radius, space, useColors, useShadow } from "@/theme";
import { BagIcon, GridIcon, HomeIcon, ScanIcon, UserIcon, type IconProps } from "./icons";
import { useBagCount } from "@/lib/bag";
import { CountBubble } from "./count-bubble";
import { Glass } from "./glass";
import { Press } from "./press";

const TABS: Record<string, { label: string; Icon: ComponentType<IconProps> }> = {
  index: { label: "Home", Icon: HomeIcon },
  shop: { label: "Shop", Icon: GridIcon },
  bag: { label: "Bag", Icon: BagIcon },
  account: { label: "Account", Icon: UserIcon },
};

/** Space a screen leaves at the bottom so its last row clears the floating bar. */
export function useTabBarClearance() {
  const insets = useSafeAreaInsets();
  return control.tabBar + Math.max(insets.bottom, space[3]) + space[8];
}

function Indicator({ active }: { active: boolean }) {
  const c = useColors();
  const reduceMotion = useReducedMotion();
  const style = useAnimatedStyle(() => ({
    width: reduceMotion ? (active ? space[4] : 0) : withSpring(active ? space[4] : 0, motion.spring.settle),
    opacity: reduceMotion ? (active ? 1 : 0) : withTiming(active ? 1 : 0, { duration: motion.duration.quick }),
  }));
  return <Animated.View style={[styles.indicator, { backgroundColor: c.pinkBright }, style]} />;
}

/** The floating ink bar from the reference, with the scan button raised in the middle. */
export function TabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const shadow = useShadow();
  const bagCount = useBagCount();

  const item = (routeName: string) => {
    const index = state.routes.findIndex((r) => r.name === routeName);
    const route = state.routes[index];
    const tab = TABS[routeName];
    if (!route || !tab) return null;
    const focused = state.index === index;
    return (
      <Press
        key={route.key}
        accessibilityRole="tab"
        accessibilityLabel={routeName === "bag" && bagCount > 0 ? `Bag, ${bagCount} ${bagCount === 1 ? "item" : "items"}` : tab.label}
        accessibilityState={{ selected: focused }}
        scaleTo={0.88}
        style={styles.item}
        onPress={() => {
          const event = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
          if (!focused && !event.defaultPrevented) navigateToTab(route.key);
        }}
      >
        <View>
          <tab.Icon color={focused ? c.paper : alpha(c.paper, 0.5)} size={icon.lg} />
          {routeName === "bag" ? <CountBubble count={bagCount} style={[styles.tabCount, { borderColor: c.contrast }]} /> : null}
        </View>
        <Indicator active={focused} />
      </Press>
    );
  };

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom: Math.max(insets.bottom, space[3]) + space[2] }]}>
      <View accessibilityRole="tablist" style={[styles.bar, { boxShadow: shadow.lift }]}>
        <Glass tone="ink" style={[StyleSheet.absoluteFill, styles.barGlass]} />
        {item("index")}
        {item("shop")}
        <Press
          accessibilityLabel="Scan a school list"
          haptic
          scaleTo={0.9}
          onPress={() => router.push("/scan")}
          style={[styles.fab, { backgroundColor: c.brand, borderColor: c.paper }]}
        >
          <ScanIcon color={c.onBrand} size={icon.xl} />
        </Press>
        {item("bag")}
        {item("account")}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: space[5], right: space[5] },
  bar: {
    height: control.tabBar,
    borderRadius: radius.pill,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    paddingHorizontal: space[2],
  },
  // Up and out from the icon's corner, so the bag outline stays readable.
  tabCount: { top: -space[2], right: -space[3] },
  barGlass: { borderRadius: radius.pill },
  item: { width: control.button, height: control.button, alignItems: "center", justifyContent: "center", borderRadius: radius.pill },
  indicator: { position: "absolute", bottom: space[1] + space.half, height: 3, borderRadius: radius.pill },
  fab: {
    width: control.fab + space[3],
    height: control.fab + space[3],
    marginTop: -space[8] - space[1],
    borderRadius: radius.pill,
    borderWidth: space[1] + space.half,
    alignItems: "center",
    justifyContent: "center",
  },
});
