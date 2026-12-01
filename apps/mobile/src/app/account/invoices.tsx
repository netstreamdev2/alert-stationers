import { formatRand } from "@alert/core/money";
import { vatIncludedCents } from "@alert/core/orders";
import { formatShortDateSA } from "@alert/core/time";
import { router } from "expo-router";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GlassCard } from "@/components/account-ui";
import { Label, LoadingState, ScreenHeader } from "@/components/chrome";
import { InvoiceIcon } from "@/components/icons";
import { Press } from "@/components/press";
import { Text } from "@/components/text";
import { useAccount } from "@/lib/account";
import { useMyOrders } from "@/lib/orders";
import { alpha, icon, space, useColors } from "@/theme";

/**
 * Proof of purchase for every paid order. Downloadable tax invoices need the store's registered
 * name and VAT number, which come from Alert Stationers; until then each row shows what it covers.
 */
export default function Invoices() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { account } = useAccount();
  const orders = useMyOrders(Boolean(account));
  if (orders.isPending) return <LoadingState label="Loading your invoices" />;
  const paid = (orders.data ?? []).filter((o) => o.paidAt);

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Invoices" back />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space[10] }]}>
        <GlassCard tone="butter">
          <Label>Proof of purchase</Label>
          <Text size="bodyLg" color="inkSoft">
            Every paid order gets a tax invoice. Downloadable PDFs arrive once the store&rsquo;s registered details are set up.
          </Text>
        </GlassCard>

        {paid.length === 0 ? (
          <GlassCard>
            <Text size="title" weight="bold">
              Nothing to invoice yet
            </Text>
            <Text size="body" color="muted">
              Invoices appear here as soon as an order is paid.
            </Text>
          </GlassCard>
        ) : (
          <GlassCard padded={false}>
            {paid.map((order, i) => (
              <Press
                key={order.id}
                accessibilityLabel={`Invoice for order ${order.id}, ${formatRand(order.totalCents)}`}
                onPress={() => router.push({ pathname: "/orders/[number]", params: { number: order.id } })}
                style={[styles.row, i < paid.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: alpha(c.ink, 0.1) }]}
              >
                <InvoiceIcon color={c.ink} size={icon.md} />
                <View style={styles.flex}>
                  <Text size="label" weight="semibold">{`Invoice · ${order.id}`}</Text>
                  <Text size="small" color="muted">{`Paid ${formatShortDateSA(order.paidAt!)} · includes VAT ${formatRand(vatIncludedCents(order.totalCents))}`}</Text>
                </View>
                <View style={styles.end}>
                  <Text size="label" weight="bold" numeric>
                    {formatRand(order.totalCents)}
                  </Text>
                  <Text size="caption" weight="semibold" color="muted" uppercase trackingEm={0.1}>
                    PDF soon
                  </Text>
                </View>
              </Press>
            ))}
          </GlassCard>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1, gap: space.half },
  content: { paddingHorizontal: space[5], gap: space[4] },
  row: { flexDirection: "row", alignItems: "center", gap: space[4], paddingHorizontal: space[5], paddingVertical: space[4] },
  end: { alignItems: "flex-end", gap: space.half },
});
