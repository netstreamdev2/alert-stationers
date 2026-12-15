import { type OrderMinimum, orderMinimumText } from "@alert/core/pricing";
import { StyleSheet, View } from "react-native";
import { Text } from "@/components/text";
import { space, useColors } from "@/theme";

/**
 * How far the bag is from the minimum order: plain words over a thin ruled line that fills in pink.
 * Only in the bag and at checkout, and only while the bag is under it.
 */
export function OrderMinimumNote({ minimum }: { minimum: OrderMinimum | undefined }) {
  const c = useColors();
  if (!minimum || minimum.met) return null;
  const text = orderMinimumText(minimum);
  const done = Math.round(((minimum.minCents - minimum.shortCents) / minimum.minCents) * 100);
  return (
    <View accessibilityRole="summary" accessibilityLiveRegion="polite" style={styles.note}>
      <Text size="body" weight="semibold">
        {text.title}
      </Text>
      <Text size="small" color="inkSoft">
        {text.detail}
      </Text>
      <View
        accessibilityRole="progressbar"
        accessibilityLabel="Towards the minimum order"
        accessibilityValue={{ min: 0, max: 100, now: done }}
        style={[styles.track, { backgroundColor: c.line }]}
      >
        <View style={[styles.fill, { width: `${done}%`, backgroundColor: c.brand }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  note: { gap: space.half },
  track: { height: 3, marginTop: space[2] },
  fill: { height: "100%" },
});
