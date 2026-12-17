import { orderDeliveryParts } from "@alert/core/delivery";
import { formatRand } from "@alert/core/money";
import { lineOutcome, orderMoney, type LineOutcome, type Order, type Shortfall } from "@alert/core/orders";
import { formatDateTimeSA } from "@alert/core/time";
import { Image } from "expo-image";
import { router } from "expo-router";
import { StyleSheet, View } from "react-native";
import { DeliveryRows } from "@/components/delivery-rows";
import { Press } from "@/components/press";
import { Tag } from "@/components/product-ui";
import { Text } from "@/components/text";
import { imageUrl } from "@/lib/api";
import { motion, radius, space, useColors } from "@/theme";

const FATE: Record<Exclude<LineOutcome["fate"], "ok">, { tag: string; tone: "ink" | "surface" }> = {
  choose: { tag: "YOUR CHOICE NEEDED", tone: "ink" },
  waiting: { tag: "WAITING FOR STOCK", tone: "surface" },
  back: { tag: "BACK IN STOCK", tone: "surface" },
  refunded: { tag: "REFUNDED", tone: "ink" },
  swapped: { tag: "SWAPPED", tone: "ink" },
};

function fateText(o: LineOutcome): string {
  switch (o.fate) {
    case "choose":
      return `${o.missingQty} not found. Choose above what you'd like instead.`;
    case "waiting":
      return `${o.missingQty} not found yet. Your box waits until it's back.`;
    case "back":
      return "It came back in stock and goes in your box.";
    case "refunded":
      return `${o.missingQty} not found: ${formatRand(o.refundCents)} back to how you paid.`;
    case "swapped":
      return `${o.missingQty} not found, so we're sending the item below instead.`;
    default:
      return "";
  }
}

/**
 * The order's items and money, flat on paper: units that weren't on the shelf are scratched out with
 * what happened instead, swaps sit under the line they replace, and the totals show what came back.
 */
export function OrderItems({ order, shortfalls }: { order: Order; shortfalls: Shortfall[] }) {
  const c = useColors();
  const money = orderMoney(order.totalCents, shortfalls, order.walletCents);
  const changed = money.refundCents > 0 || money.creditCents > 0;
  return (
    <View style={[styles.section, { borderTopColor: c.line }]}>
      <Text size="caption" weight="extrabold" color="pink" uppercase trackingEm={0.1} accessibilityRole="header">
        Items
      </Text>
      {order.lines.map((l) => {
        const o = lineOutcome(l, shortfalls);
        const short = o.missingQty > 0;
        const gone = o.packedQty === 0;
        return (
          <View key={`${l.slug}-${l.option ?? ""}`} style={[styles.line, { borderTopColor: c.line }]}>
            <View style={styles.row}>
              <View style={styles.flex}>
                <Text size="body" weight="semibold" color={gone ? "muted" : "ink"} strike={gone}>
                  {l.name}
                </Text>
                <Text size="small" color="muted">
                  {l.optionLabel ? `${l.optionLabel} · ` : ""}
                  {short ? (
                    <>
                      {o.packedQty > 0 ? `${o.packedQty} packed · ` : ""}
                      <Text size="small" color="muted" strike>{`${o.missingQty} × ${formatRand(l.unitPriceCents)}`}</Text>
                    </>
                  ) : (
                    `${l.qty} × ${formatRand(l.unitPriceCents)}`
                  )}
                </Text>
              </View>
              <View style={styles.end}>
                <Text size="body" weight="semibold" numeric>
                  {formatRand(l.qty * l.unitPriceCents)}
                </Text>
                {short ? <Text size="small" color="muted" numeric>{`${formatRand(o.packedQty * l.unitPriceCents)} packed`}</Text> : null}
              </View>
            </View>
            {o.fate !== "ok" ? (
              <View style={styles.fate}>
                <Tag tone={FATE[o.fate].tone}>{FATE[o.fate].tag}</Tag>
                <Text size="small" color="inkSoft" style={styles.flex}>
                  {fateText(o)}
                </Text>
              </View>
            ) : null}
            {o.alternative ? (
              <View style={[styles.alt, { borderLeftColor: c.pink }]}>
                <View style={[styles.thumb, { backgroundColor: c.tintSand }]}>
                  {o.alternative.image?.startsWith("/") ? (
                    <Image
                      source={{ uri: imageUrl(o.alternative.image) }}
                      style={StyleSheet.absoluteFill}
                      contentFit="contain"
                      transition={motion.duration.quick}
                    />
                  ) : null}
                </View>
                <View style={styles.flex}>
                  <Text size="caption" weight="extrabold" color="pink" uppercase trackingEm={0.1}>
                    Instead
                  </Text>
                  <Text size="body" weight="semibold">
                    {o.alternative.name}
                  </Text>
                  <Text size="small" color="muted">
                    {`${o.alternative.qty} × ${formatRand(o.alternative.unitCents)}${o.creditCents > 0 ? ` · ${formatRand(o.creditCents)} difference to your wallet` : ""}`}
                  </Text>
                </View>
                <Text size="body" weight="semibold" numeric>
                  {formatRand(o.alternative.qty * o.alternative.unitCents)}
                </Text>
              </View>
            ) : null}
          </View>
        );
      })}

      <View style={[styles.totals, { borderTopColor: c.line }]}>
        <Row label="Subtotal" value={formatRand(order.subtotalCents)} />
        {order.method === "collect" ? (
          <Row label="Collection" value="Free" />
        ) : (
          <DeliveryRows
            charge={{
              ...orderDeliveryParts({
                deliveryCents: order.deliveryCents,
                heavyCents: order.deliveryHeavyCents ?? 0,
                remoteCents: order.deliveryRemoteCents ?? 0,
              }),
              // The band isn't kept with the order, so the line says "by weight or box size".
              heavyOverKg: null,
            }}
          />
        )}
        <Row label={changed ? "You paid" : "Total"} value={formatRand(order.totalCents)} strong rule />
        {money.walletCents > 0 ? (
          <Row
            label={money.walletCents === order.totalCents ? "All from your wallet" : "Of which from your wallet"}
            value={formatRand(money.walletCents)}
          />
        ) : null}
        {money.refundCents > 0 ? <Row label="Refund, back to how you paid" value={`−${formatRand(money.refundCents)}`} /> : null}
        {money.creditCents > 0 ? (
          <Press
            accessibilityRole="link"
            accessibilityLabel="To your wallet, see your wallet"
            onPress={() => router.push("/account/credits")}
          >
            <Row label="To your wallet" value={`−${formatRand(money.creditCents)}`} link />
          </Press>
        ) : null}
        {changed ? <Row label="Your order now costs" value={formatRand(money.netCents)} strong rule /> : null}
        {money.pending ? (
          <Text size="small" weight="semibold" color="pink">
            Some items are still being decided, so this can still change.
          </Text>
        ) : null}
      </View>
      <Text
        size="small"
        color="muted"
      >{`${order.method === "collect" ? "Collect in store" : "Courier delivery"} · placed ${formatDateTimeSA(order.placedAt)}`}</Text>
    </View>
  );
}

function Row({ label, value, strong, rule, link }: { label: string; value: string; strong?: boolean; rule?: boolean; link?: boolean }) {
  const c = useColors();
  return (
    <View style={[styles.row, rule && [styles.rule, { borderTopColor: c.line }]]}>
      <Text
        size={strong ? "label" : "body"}
        weight={strong ? "bold" : "regular"}
        color={strong ? "ink" : "inkSoft"}
        style={link && styles.link}
      >
        {label}
      </Text>
      <Text size={strong ? "title" : "body"} weight={strong ? "bold" : "semibold"} numeric>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: space[6], paddingTop: space[4], borderTopWidth: StyleSheet.hairlineWidth, gap: space[3] },
  line: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space[3], gap: space[2] },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: space[3] },
  flex: { flex: 1 },
  end: { alignItems: "flex-end" },
  fate: { flexDirection: "row", alignItems: "center", gap: space[2], flexWrap: "wrap" },
  alt: { flexDirection: "row", alignItems: "center", gap: space[3], marginLeft: space[2], paddingLeft: space[3], borderLeftWidth: 2 },
  thumb: { width: space[12], height: space[12], borderRadius: radius.tile, overflow: "hidden" },
  totals: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space[3], gap: space[2] },
  rule: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space[3] },
  link: { textDecorationLine: "underline" },
});
