import { COURIER_NAME, courierTrackingUrl } from "@alert/core/courier";
import { trackingView } from "@alert/core/tracking";
import type { Shipment } from "@alert/db/shipment";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { StyleSheet, View } from "react-native";
import { Press } from "@/components/press";
import { Text } from "@/components/text";
import { alpha, control, radius, space, tracking, useColors } from "@/theme";

/** The parcel on the order screen: when it arrives, the latest news, and the way to its tracking screen. */
export function CourierTracking({ shipment, number, now }: { shipment: Shipment; number: string; now: number }) {
  const c = useColors();
  const view = trackingView(shipment, now);
  const latest = view.days[0]?.events[0];
  // Only a real booking has a number the courier's own page knows (not the pretend courier).
  const track = shipment.provider === "shiplogic" ? courierTrackingUrl(shipment.tracking_ref) : null;
  return (
    <View style={[styles.block, { borderColor: alpha(c.ink, 0.1) }]}>
      <Text size="caption" weight="extrabold" color="pink" uppercase trackingEm={tracking.label} accessibilityRole="header">
        Your parcel
      </Text>
      <View>
        <Text size="body" color="muted">
          {view.eyebrow === "Your parcel" ? COURIER_NAME : view.eyebrow}
        </Text>
        <Text size="heading" weight="extrabold" display>
          {view.headline}
        </Text>
      </View>
      {latest ? (
        <Text size="bodyLg" color="inkSoft">
          {latest.text}
          <Text size="bodyLg" color="muted">{` · ${view.days[0]!.day} ${latest.time}`}</Text>
        </Text>
      ) : null}
      <View style={styles.actions}>
        <Press accessibilityLabel="Track your parcel" haptic scaleTo={0.97} onPress={() => router.push(`/orders/${number}/tracking`)} style={[styles.track, { backgroundColor: c.contrast }]}>
          <Text size="label" weight="bold" color="onContrast">
            Track your parcel
          </Text>
        </Press>
        {track ? (
          <Press
            accessibilityRole="link"
            accessibilityLabel={`Track on ${COURIER_NAME}`}
            accessibilityHint="Opens their tracking page"
            onPress={() => void WebBrowser.openBrowserAsync(track, { createTask: false })}
            style={styles.link}
          >
            <Text size="body" weight="semibold">{`Track on ${COURIER_NAME}`}</Text>
          </Press>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, marginTop: space[3], paddingVertical: space[5], gap: space[2] },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: space[5], rowGap: space[1], marginTop: space[2] },
  track: { minHeight: control.field, borderRadius: radius.pill, paddingHorizontal: space[6], justifyContent: "center" },
  link: { minHeight: control.round, justifyContent: "center" },
});
