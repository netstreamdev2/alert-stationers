import { formatDateTimeSA } from "@alert/core/time";
import { router, type Href } from "expo-router";
import { useEffect } from "react";
import { FlatList, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ErrorState, LoadingState, ScreenHeader } from "@/components/chrome";
import { Press } from "@/components/press";
import { Text } from "@/components/text";
import { useAccount } from "@/lib/account";
import { useAlerts, useMarkAlertsRead, type Alert } from "@/lib/alerts";
import { space, useColors } from "@/theme";

const KIND_LABEL: Record<Alert["kind"], string> = {
  order: "Order update",
  shortfall: "Your choice needed",
  refund: "Refund",
  wallet: "Wallet",
};

/**
 * Every notice about the customer's orders and wallet, newest first, flat on paper like a chat list.
 * What's new is in bold with "New" in its label; they count as read once seen.
 */
export default function Alerts() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { account } = useAccount();
  const alerts = useAlerts(Boolean(account));
  const markRead = useMarkAlertsRead();
  const unread = (alerts.data ?? []).filter((a) => !a.read).length;
  const { mutate } = markRead;

  useEffect(() => {
    if (unread === 0) return;
    const timer = setTimeout(() => mutate(), 1500);
    return () => clearTimeout(timer);
  }, [unread, mutate]);

  if (alerts.isPending) return <LoadingState label="Loading your alerts" />;
  if (alerts.isError) return <ErrorState error={alerts.error} onRetry={() => void alerts.refetch()} />;

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Alerts" back />
      <FlatList
        data={alerts.data}
        keyExtractor={(a) => String(a.id)}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space[10] }]}
        ListHeaderComponent={
          <Text size="body" color="inkSoft" style={styles.lead}>
            Everything about your orders, newest first. We email each one too.
          </Text>
        }
        ListEmptyComponent={
          <View style={[styles.row, { borderTopColor: c.line }]}>
            <Text size="title" weight="bold">
              Nothing yet
            </Text>
            <Text size="body" color="muted">
              When an order moves on, or we need your choice about something, it shows up here.
            </Text>
          </View>
        }
        renderItem={({ item: a }) => (
          <Press
            accessibilityLabel={`${a.read ? "" : "New. "}${a.title}. ${a.body}`}
            onPress={a.href ? () => router.push(a.href as Href) : undefined}
            disabled={!a.href}
            scaleTo={0.99}
            style={[styles.row, { borderTopColor: c.line }]}
          >
            <Text size="caption" weight="extrabold" color={a.needsAction ? "pink" : a.read ? "muted" : "ink"} uppercase trackingEm={0.1}>
              {`${KIND_LABEL[a.kind]}${a.read ? "" : " · New"}`}
            </Text>
            <Text size="label" weight={a.read ? "semibold" : "extrabold"}>
              {a.title}
            </Text>
            <Text size="small" color="inkSoft">
              {a.body}
            </Text>
            <Text size="small" color="muted">
              {formatDateTimeSA(a.at)}
            </Text>
          </Press>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: space[5] },
  lead: { marginBottom: space[4] },
  row: { borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: space[4], gap: space.half },
});
