import { formatRand } from "@alert/core/money";
import { vatIncludedCents } from "@alert/core/orders";
import { formatShortDateSA } from "@alert/core/time";
import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GlassCard } from "@/components/account-ui";
import { Label, LoadingState, ScreenHeader } from "@/components/chrome";
import { InvoiceIcon } from "@/components/icons";
import { Press } from "@/components/press";
import { Text } from "@/components/text";
import { useAccount } from "@/lib/account";
import { shareOrderPdf } from "@/lib/collect-pass";
import { useMyOrders } from "@/lib/orders";
import { alpha, icon, space, useColors } from "@/theme";

/**
 * A PDF for every paid order, opened in the share sheet. It's titled "Proof of purchase" until the
 * store's registered name and VAT number are set (they come from Alert Stationers).
 */
export default function Invoices() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { account } = useAccount();
  const orders = useMyOrders(Boolean(account));
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function open(number: string) {
    if (busy) return;
    setBusy(number);
    setError(null);
    try {
      await shareOrderPdf(number, "invoice");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  if (orders.isPending) return <LoadingState label="Loading your invoices" />;
  const paid = (orders.data ?? []).filter((o) => o.paidAt);

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Invoices" back />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space[10] }]}>
        <GlassCard tone="butter">
          <Label>Proof of purchase</Label>
          <Text size="bodyLg" color="inkSoft">
            Tap an order for its PDF, to save, print or send.
          </Text>
        </GlassCard>
        {error ? (
          <Text size="body" weight="semibold" color="error" accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : null}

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
                onPress={() => void open(order.id)}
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
                    {busy === order.id ? "Opening…" : "PDF"}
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
