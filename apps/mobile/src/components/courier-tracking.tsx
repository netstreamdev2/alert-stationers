import { COURIER_NAME, courierTrackingUrl, SHIPMENT_LABELS } from "@alert/core/courier";
import { formatDateTimeSA } from "@alert/core/time";
import type { Shipment } from "@alert/db/shipment";
import * as WebBrowser from "expo-web-browser";
import { StyleSheet, View } from "react-native";
import { Label } from "@/components/chrome";
import { Press } from "@/components/press";
import { Text } from "@/components/text";
import { control, radius, space, useColors } from "@/theme";

/** The parcel, once the courier has it: tracking number and what the courier has said, newest first. */
export function CourierTracking({ shipment }: { shipment: Shipment }) {
  const c = useColors();
  // Only a real booking has a number the courier's own page knows (not the pretend courier).
  const track = shipment.provider === "shiplogic" ? courierTrackingUrl(shipment.tracking_ref) : null;
  return (
    <View style={[styles.block, { borderColor: c.line }]}>
      <Label>{COURIER_NAME}</Label>
      <View>
        <Text size="small" color="muted">
          Tracking number
        </Text>
        <Text size="heading" weight="extrabold" numeric selectable>
          {shipment.tracking_ref ?? ""}
        </Text>
      </View>
      <Text size="body" weight="semibold">
        {SHIPMENT_LABELS[shipment.status]}
      </Text>
      {track ? (
        <Press
          accessibilityRole="link"
          accessibilityLabel={`Track on ${COURIER_NAME}`}
          accessibilityHint="Opens their tracking page"
          onPress={() => void WebBrowser.openBrowserAsync(track, { createTask: false })}
          style={[styles.track, { borderColor: c.lineStrong }]}
        >
          <Text size="label" weight="bold">
            {`Track on ${COURIER_NAME}`}
          </Text>
        </Press>
      ) : null}
      {shipment.shipment_events.length > 0 ? (
        <View style={[styles.events, { borderTopColor: c.line }]}>
          {shipment.shipment_events.map((e) => (
            <View key={`${e.at}-${e.status}`}>
              <Text size="small" weight="semibold">
                {e.description}
              </Text>
              <Text size="small" color="muted">
                {formatDateTimeSA(e.at)}
                {e.location ? ` · ${e.location}` : ""}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: space[5], gap: space[2] },
  track: {
    alignSelf: "flex-start",
    minHeight: control.round,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: space[5],
    justifyContent: "center",
    marginTop: space[1],
  },
  events: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space[3], marginTop: space[1], gap: space[3] },
});
