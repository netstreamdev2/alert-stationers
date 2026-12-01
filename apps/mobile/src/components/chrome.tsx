/** Screen furniture: round icon buttons, the screen header, and the shared states. */
import { router } from "expo-router";
import type { ReactNode } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ApiError } from "@/lib/api";
import { useBagCount } from "@/lib/bag";
import { control, icon, radius, space, tracking, useColors } from "@/theme";
import { ArrowLeftIcon, BagIcon } from "./icons";
import { CountBubble } from "./count-bubble";
import { Glass } from "./glass";
import { Press } from "./press";
import { Text } from "./text";

export function RoundButton({ label, onPress, children, frosted }: { label: string; onPress: () => void; children: ReactNode; frosted?: boolean }) {
  const c = useColors();
  return (
    <Press
      accessibilityLabel={label}
      onPress={onPress}
      scaleTo={0.9}
      style={[styles.round, frosted ? null : { backgroundColor: c.surface, borderColor: c.line, borderWidth: StyleSheet.hairlineWidth }]}
    >
      {frosted ? <Glass interactive style={[StyleSheet.absoluteFill, styles.roundGlass]} /> : null}
      {children}
    </Press>
  );
}

export function BackButton({ frosted }: { frosted?: boolean }) {
  const c = useColors();
  return (
    <RoundButton label="Back" frosted={frosted} onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}>
      <ArrowLeftIcon color={c.ink} size={icon.md} />
    </RoundButton>
  );
}

export function BagButton({ frosted }: { frosted?: boolean }) {
  const c = useColors();
  const count = useBagCount();
  return (
    <RoundButton label={count > 0 ? `Bag, ${count} ${count === 1 ? "item" : "items"}` : "Bag, empty"} frosted={frosted} onPress={() => router.navigate("/bag")}>
      <BagIcon color={c.ink} size={icon.md} />
      <CountBubble count={count} />
    </RoundButton>
  );
}

/** Back, a centred title, and an optional action on the right. */
export function ScreenHeader({ title, back, right }: { title: string; back?: boolean; right?: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.header, { paddingTop: insets.top + space[1] }]}>
      <View style={styles.headerSide}>{back ? <BackButton /> : null}</View>
      <Text size="title" weight="bold" align="center" numberOfLines={1} accessibilityRole="header" style={styles.headerTitle}>
        {title}
      </Text>
      <View style={[styles.headerSide, styles.headerRight]}>{right}</View>
    </View>
  );
}

/** Small caps behind a ruled line: the typographic status label (no dot-in-a-pill). */
export function Label({ children }: { children: string }) {
  const c = useColors();
  return (
    <View style={styles.label}>
      <Text size="caption" weight="semibold" color="muted" uppercase trackingEm={tracking.label}>
        {children}
      </Text>
      <View style={[styles.labelRule, { backgroundColor: c.line }]} />
    </View>
  );
}

export function Button({ label, onPress, tone = "brand" }: { label: string; onPress: () => void; tone?: "brand" | "quiet" }) {
  const c = useColors();
  return (
    <Press
      accessibilityLabel={label}
      onPress={onPress}
      haptic
      scaleTo={0.97}
      style={[styles.button, tone === "brand" ? { backgroundColor: c.brand } : { backgroundColor: c.surface, borderColor: c.line, borderWidth: 1 }]}
    >
      <Text size="label" weight="bold" color={tone === "brand" ? "onBrand" : "ink"}>
        {label}
      </Text>
    </Press>
  );
}

export function LoadingState({ label = "Loading" }: { label?: string }) {
  const c = useColors();
  return (
    <View style={styles.centre} accessible accessibilityLabel={label} accessibilityRole="progressbar">
      <ActivityIndicator color={c.pink} />
    </View>
  );
}

/** What went wrong, in shopper words, with the one thing they can do about it. */
export function ErrorState({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const kind = error instanceof ApiError ? error.kind : "server";
  const copy = {
    offline: { title: "You're offline", body: "Check your connection. We'll pick up where you left off as soon as you're back." },
    timeout: { title: "That took too long", body: "The connection is slow right now. Try again in a moment." },
    server: { title: "Something went wrong on our side", body: "It's not you. Try again in a moment." },
    "bad-data": { title: "We couldn't read that", body: "Something unexpected came back from the shop. Try again in a moment." },
    "update-required": { title: "Time to update", body: "This version of the app is out of date. Update it from your app store to keep shopping." },
  }[kind];
  return (
    <View style={styles.centre}>
      <Text size="heading" weight="extrabold" display align="center" accessibilityRole="header">
        {copy.title}
      </Text>
      <Text size="bodyLg" color="muted" align="center" style={styles.errorBody}>
        {copy.body}
      </Text>
      {kind !== "update-required" ? <Button label="Try again" onPress={onRetry} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  round: { width: control.round, height: control.round, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  roundGlass: { borderRadius: radius.pill },
  header: { flexDirection: "row", alignItems: "center", gap: space[2], paddingHorizontal: space[5], paddingBottom: space[3] },
  headerSide: { width: control.round },
  headerRight: { alignItems: "flex-end" },
  headerTitle: { flex: 1 },
  label: { flexDirection: "row", alignItems: "center", gap: space[3] },
  labelRule: { flex: 1, height: StyleSheet.hairlineWidth },
  button: {
    height: control.button,
    borderRadius: radius.pill,
    paddingHorizontal: space[8],
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
  },
  centre: { flex: 1, alignItems: "center", justifyContent: "center", padding: space[8], gap: space[2] },
  errorBody: { maxWidth: 300, marginBottom: space[5] },
});
