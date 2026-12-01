import { formatRand } from "@alert/core/money";
import { STATUS_LABELS, orderProgress } from "@alert/core/orders";
import { formatShortDateSA } from "@alert/core/time";
import { router } from "expo-router";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GlassCard } from "@/components/account-ui";
import { Button, ErrorState, LoadingState, ScreenHeader } from "@/components/chrome";
import { Press } from "@/components/press";
import { Text } from "@/components/text";
import { useAccount } from "@/lib/account";
import { useMyOrders } from "@/lib/orders";
import { useNow } from "@/lib/use-now";
import { radius, space, useColors } from "@/theme";

/** Every order, newest first, each with where it's at. */
export default function Orders() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { account } = useAccount();
  const orders = useMyOrders(Boolean(account));
  const now = useNow();

  if (orders.isPending) return <LoadingState label="Loading your orders" />;
  if (orders.isError) return <ErrorState error={orders.error} onRetry={() => void orders.refetch()} />;
  const list = orders.data ?? [];

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Orders" back />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space[10] }]}>
        {list.length === 0 ? (
          <GlassCard>
            <Text size="hero" weight="extrabold" display>
              No orders{" "}
              <Text accent size="hero" color="pink">
                yet.
              </Text>
            </Text>
            <Text size="bodyLg" color="inkSoft">
              When you order, you&rsquo;ll follow it here from paid to packed to in your hands.
            </Text>
            <View style={styles.cta}>
              <Button label="Start shopping" onPress={() => router.navigate("/shop")} />
            </View>
          </GlassCard>
        ) : (
          list.map((order) => {
            const progress = orderProgress(order, now);
            const done = progress.steps.filter((s) => s.done).length;
            const items = order.lines.reduce((n, l) => n + l.qty, 0);
            const alert = progress.status === "payment-failed" || progress.status === "awaiting-payment";
            return (
              <Press
                key={order.id}
                accessibilityLabel={`Order ${order.id}, ${STATUS_LABELS[progress.status]}, ${items} items, ${formatRand(order.totalCents)}`}
                onPress={() => router.push({ pathname: "/orders/[number]", params: { number: order.id } })}
                scaleTo={0.985}
              >
                <GlassCard>
                  <View style={styles.rowBetween}>
                    <Text size="label" weight="extrabold" numeric>
                      {order.id}
                    </Text>
                    <Text size="small" color="muted">
                      {formatShortDateSA(order.placedAt)}
                    </Text>
                  </View>
                  <Text size="title" weight="bold" color={alert ? "pink" : "ink"}>
                    {STATUS_LABELS[progress.status]}
                  </Text>
                  {order.paidAt ? (
                    <View style={[styles.track, { backgroundColor: c.line }]}>
                      <View style={[styles.fill, { backgroundColor: c.brand, width: `${(done / progress.steps.length) * 100}%` }]} />
                    </View>
                  ) : null}
                  <View style={styles.rowBetween}>
                    <Text size="small" color="muted" numberOfLines={1} style={styles.flex}>
                      {order.lines.map((l) => l.name.split(",")[0]).join(", ")}
                    </Text>
                    <Text size="label" weight="bold" numeric>
                      {formatRand(order.totalCents)}
                    </Text>
                  </View>
                </GlassCard>
              </Press>
            );
          })
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  content: { paddingHorizontal: space[5], gap: space[3] },
  cta: { marginTop: space[3], alignItems: "flex-start" },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: space[3] },
  track: { height: space[1], borderRadius: radius.pill, overflow: "hidden", marginVertical: space[1] },
  fill: { height: "100%", borderRadius: radius.pill },
});
