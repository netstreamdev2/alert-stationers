import { COURIER_NAME, SHIPMENT_LABELS } from "@alert/core/courier";
import { formatDateTimeSA } from "@alert/core/time";
import type { Shipment } from "@alert/db/shipment";
import { StyleSheet, View } from "react-native";
import { Label } from "@/components/chrome";
import { Text } from "@/components/text";
import { space, useColors } from "@/theme";

/** The parcel, once the courier has it: tracking number and what the courier has said, newest first. */
export function CourierTracking({ shipment }: { shipment: Shipment }) {
  const c = useColors();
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
  events: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space[3], marginTop: space[1], gap: space[3] },
});
