import { formatRand } from "@alert/core/money";
import { STATUS_LABELS, orderProgress } from "@alert/core/orders";
import { formatShortDateSA } from "@alert/core/time";
import { router } from "expo-router";
import { ScrollView, StyleSheet, View } from "react-native";
import { Button, Label, LoadingState, ScreenHeader } from "@/components/chrome";
import { ChevronRightIcon } from "@/components/icons";
import { Press } from "@/components/press";
import { useTabBarClearance } from "@/components/tab-bar";
import { Text } from "@/components/text";
import { useAccount, useSignOut } from "@/lib/account";
import { useMyOrders } from "@/lib/orders";
import { useNow } from "@/lib/use-now";
import { icon, radius, space, useColors } from "@/theme";

export default function Account() {
  const c = useColors();
  const clearance = useTabBarClearance();
  const { account, ready } = useAccount();
  const orders = useMyOrders(Boolean(account));
  const signOut = useSignOut();
  const now = useNow();

  if (!ready) return <LoadingState label="Loading your account" />;

  if (!account) {
    return (
      <View style={styles.screen}>
        <ScreenHeader title="Account" />
        <View style={styles.signedOut}>
          <Label>Your account</Label>
          <Text size="hero" weight="extrabold" display accessibilityRole="header">
            Track orders,{" "}
            <Text accent size="hero" color="pink">
              ask for returns.
            </Text>
          </Text>
          <Text size="bodyLg" color="muted">
            Sign in with a code we email you. No password, and your bag comes with you.
          </Text>
          <View style={styles.action}>
            <Button label="Sign in" onPress={() => router.push("/sign-in?next=/account")} />
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Account" />
      <ScrollView contentContainerStyle={{ paddingHorizontal: space[5], paddingBottom: clearance, gap: space[5] }}>
        <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.line }]}>
          <Text size="caption" weight="semibold" color="muted" uppercase trackingEm={0.1}>
            Signed in as
          </Text>
          <Text size="lead" weight="bold">
            {account.email}
          </Text>
        </View>

        <View style={styles.section}>
          <Label>Your orders</Label>
          {orders.isPending ? (
            <Text size="body" color="muted">
              Loading…
            </Text>
          ) : (orders.data ?? []).length === 0 ? (
            <Text size="body" color="muted">
              No orders yet.
            </Text>
          ) : (
            (orders.data ?? []).map((order) => {
              const progress = orderProgress(order, now);
              return (
                <Press
                  key={order.id}
                  accessibilityLabel={`Order ${order.id}, ${STATUS_LABELS[progress.status]}, ${formatRand(order.totalCents)}`}
                  onPress={() => router.push({ pathname: "/orders/[number]", params: { number: order.id } })}
                  scaleTo={0.98}
                  style={[styles.order, { backgroundColor: c.surface, borderColor: c.line }]}
                >
                  <View style={styles.flex}>
                    <Text size="label" weight="bold" numeric>
                      {order.id}
                    </Text>
                    <Text size="small" color="muted">
                      {`${formatShortDateSA(order.placedAt)} · ${order.lines.reduce((n, l) => n + l.qty, 0)} items · ${formatRand(order.totalCents)}`}
                    </Text>
                    <Text size="small" weight="semibold" color={progress.status === "payment-failed" ? "error" : "pink"}>
                      {STATUS_LABELS[progress.status]}
                    </Text>
                  </View>
                  <ChevronRightIcon color={c.muted} size={icon.md} />
                </Press>
              );
            })
          )}
        </View>

        <Press accessibilityLabel="Sign out" onPress={() => void signOut()} style={styles.signOut}>
          <Text size="body" weight="semibold" color="muted">
            Sign out
          </Text>
        </Press>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1, gap: space.half },
  signedOut: { flex: 1, justifyContent: "center", paddingHorizontal: space[6], gap: space[3] },
  action: { marginTop: space[4], alignItems: "flex-start" },
  card: { borderWidth: 1, borderRadius: radius.card, padding: space[5], gap: space[1] },
  section: { gap: space[3] },
  order: { flexDirection: "row", alignItems: "center", gap: space[3], borderWidth: 1, borderRadius: radius.tile, padding: space[4] },
  signOut: { alignSelf: "center", paddingVertical: space[3] },
});
