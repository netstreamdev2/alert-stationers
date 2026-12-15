import * as Haptics from "expo-haptics";
import { router, type Href } from "expo-router";
import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { SlideInUp, SlideOutUp } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Press } from "@/components/press";
import { Text } from "@/components/text";
import { useAccount } from "@/lib/account";
import { useLiveAlerts } from "@/lib/alerts";
import { useWalletSync } from "@/lib/wallet";
import { motion, radius, space, useColors } from "@/theme";

const SHOW_MS = 6000;

/**
 * A new alert while the app is open drops in from the top for a few seconds: what happened, and a
 * tap to go there. Ink on paper with a pink line for anything that needs the customer.
 */
export function AlertBanner() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { account } = useAccount();
  const { latest, dismiss } = useLiveAlerts(account?.id ?? null);
  useWalletSync(account?.id ?? null);

  useEffect(() => {
    if (!latest) return;
    void Haptics.notificationAsync(
      latest.needsAction ? Haptics.NotificationFeedbackType.Warning : Haptics.NotificationFeedbackType.Success,
    );
    const timer = setTimeout(dismiss, latest.needsAction ? SHOW_MS * 2 : SHOW_MS);
    return () => clearTimeout(timer);
  }, [latest, dismiss]);

  if (!latest) return null;
  return (
    <Animated.View
      key={latest.id}
      entering={SlideInUp.duration(motion.duration.base)}
      exiting={SlideOutUp.duration(motion.duration.quick)}
      style={[styles.wrap, { top: insets.top + space[2] }]}
      pointerEvents="box-none"
    >
      <Press
        accessibilityRole="alert"
        accessibilityLabel={`${latest.title}. ${latest.body}`}
        accessibilityHint={latest.href ? "Opens it" : undefined}
        onPress={() => {
          dismiss();
          if (latest.href) router.push(latest.href as Href);
        }}
        scaleTo={0.98}
        style={[styles.banner, { backgroundColor: c.contrast }]}
      >
        {latest.needsAction ? <View style={[styles.edge, { backgroundColor: c.pink }]} /> : null}
        <View style={styles.flex}>
          <Text size="caption" weight="extrabold" color={latest.needsAction ? "pink" : "contrastMuted"} uppercase trackingEm={0.1}>
            {latest.needsAction ? "Your choice needed" : "Alert Stationers"}
          </Text>
          <Text size="label" weight="bold" color="onContrast" numberOfLines={2}>
            {latest.title}
          </Text>
          <Text size="small" color="contrastMuted" numberOfLines={2}>
            {latest.body}
          </Text>
        </View>
        <Press accessibilityLabel="Dismiss" onPress={dismiss} hitSlop={10} style={styles.close}>
          <Text size="small" weight="bold" color="contrastMuted">
            Close
          </Text>
        </Press>
      </Press>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: space[3], right: space[3], zIndex: 50 },
  banner: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: space[3],
    padding: space[4],
    borderRadius: radius.card,
    overflow: "hidden",
  },
  edge: { position: "absolute", left: 0, top: 0, bottom: 0, width: space[1] },
  flex: { flex: 1, gap: space.half },
  close: { paddingTop: space.half },
});
