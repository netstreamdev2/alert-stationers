import { deliveryAmountText, deliveryLineHint, deliveryLines, freeDeliveryText, type DeliveryCharge } from "@alert/core/delivery";
import { formatRand } from "@alert/core/money";
import { StyleSheet, View } from "react-native";
import { Text } from "@/components/text";
import { space, useColors } from "@/theme";

/**
 * An order summary's delivery rows: the fee ("Free" when waived), then each surcharge with a line
 * saying why. The same words as the website and the invoice.
 */
export function DeliveryRows({ charge }: { charge: Pick<DeliveryCharge, "standardCents" | "heavyCents" | "remoteCents" | "heavyOverKg"> }) {
  return (
    <>
      {deliveryLines(charge).map((line) => {
        const hint = deliveryLineHint(line, charge.heavyOverKg);
        return (
          <View key={line.key} style={styles.row}>
            <View style={styles.label}>
              <Text size="body" color="inkSoft">
                {line.label}
              </Text>
              {hint ? (
                <Text size="caption" color="muted">
                  {hint}
                </Text>
              ) : null}
            </View>
            <Text size="body" weight="semibold" numeric>
              {deliveryAmountText(line.cents)}
            </Text>
          </View>
        );
      })}
    </>
  );
}

/** How far the bag is from free delivery: plain words over a thin ruled line that fills in pink. */
export function FreeDeliveryNote({
  shortCents,
  freeFromCents,
  charge,
}: {
  shortCents: number | null;
  freeFromCents: number | null;
  /** The bag's delivery as it stands: with a surcharge, reaching the total doesn't make it free. */
  charge: Pick<DeliveryCharge, "standardCents" | "heavyCents" | "remoteCents">;
}) {
  const c = useColors();
  const text = freeDeliveryText(shortCents, freeFromCents, charge);
  if (!text || shortCents === null || !freeFromCents) return null;
  const done = Math.min(100, Math.max(0, Math.round(((freeFromCents - shortCents) / freeFromCents) * 100)));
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
        accessibilityLabel={`Goods total towards ${formatRand(freeFromCents)}`}
        accessibilityValue={{ min: 0, max: 100, now: done }}
        style={[styles.track, { backgroundColor: c.line }]}
      >
        <View style={[styles.fill, { width: `${done}%`, backgroundColor: c.brand }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: space[3] },
  label: { flex: 1, gap: space.half },
  note: { gap: space.half },
  track: { height: 3, marginTop: space[2] },
  fill: { height: "100%" },
});
