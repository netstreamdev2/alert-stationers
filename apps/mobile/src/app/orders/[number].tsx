import { formatRand } from "@alert/core/money";
import { STATUS_LABELS, orderProgress } from "@alert/core/orders";
import { formatDateTimeSA, formatTimeSA } from "@alert/core/time";
import { useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, ErrorState, Label, LoadingState, ScreenHeader } from "@/components/chrome";
import { CheckIcon } from "@/components/icons";
import { Text } from "@/components/text";
import { API_ORIGIN } from "@/lib/api";
import { useOrder } from "@/lib/orders";
import { db } from "@/lib/supabase";
import { useNow } from "@/lib/use-now";
import { icon, radius, space, useColors } from "@/theme";

/** One order, tracking live: it moves on the moment the payment lands or staff update it. */
export default function OrderScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { number } = useLocalSearchParams<{ number: string }>();
  const order = useOrder(number);
  const now = useNow();
  const [payError, setPayError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);

  if (order.isPending) return <LoadingState label="Loading your order" />;
  if (order.isError) return <ErrorState error={order.error} onRetry={() => void order.refetch()} />;
  if (!order.data) {
    return (
      <View style={styles.screen}>
        <ScreenHeader title="Order" back />
        <View style={styles.centre}>
          <Text size="heading" weight="extrabold" display align="center">
            We can&rsquo;t find that order
          </Text>
        </View>
      </View>
    );
  }

  const o = order.data;
  const progress = orderProgress(o, now || Date.parse(o.placedAt));
  const awaiting = !o.paidAt && !o.cancelledAt;

  // A fresh payment link for this order (the server checks it's ours and still unpaid).
  async function pay() {
    setOpening(true);
    setPayError(null);
    try {
      const { data } = await db.auth.getSession();
      const response = await fetch(`${API_ORIGIN}/api/v1/orders/${encodeURIComponent(o.id)}/pay-link`, {
        method: "POST",
        headers: { Authorization: `Bearer ${data.session?.access_token ?? ""}`, Accept: "application/json" },
      });
      const body = (await response.json().catch(() => ({}))) as { payUrl?: string; error?: string };
      if (!response.ok || !body.payUrl) throw new Error(body.error ?? "We couldn't open the payment page.");
      await WebBrowser.openBrowserAsync(body.payUrl, { presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET, createTask: false });
    } catch (e) {
      setPayError(e instanceof Error ? e.message : "We couldn't open the payment page.");
    } finally {
      setOpening(false);
    }
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title={o.id} back />
      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + space[10] }]}>
        <Label>{`Order ${o.id}`}</Label>
        <Text size="hero" weight="extrabold" display accessibilityRole="header" accessibilityLiveRegion="polite">
          {STATUS_LABELS[progress.status]}
        </Text>
        {awaiting ? (
          <Text size="bodyLg" color="inkSoft">
            {o.failedAt ? "The payment didn't go through. Nothing was charged." : "Waiting for your payment. This page updates by itself once it's through."}
          </Text>
        ) : null}

        {awaiting ? (
          <View style={styles.payRow}>
            <Button label={opening ? "Opening…" : o.failedAt ? "Try paying again" : "Pay now"} onPress={() => void pay()} />
            {payError ? (
              <Text size="small" weight="semibold" color="error" align="center">
                {payError}
              </Text>
            ) : null}
          </View>
        ) : null}

        {o.paidAt ? (
          <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.line }]}>
            {progress.steps.map((step) => (
              <View key={step.status} style={styles.step} accessible accessibilityLabel={`${step.label}${step.done ? ", done" : ", coming up"}`}>
                <View style={[styles.dot, { backgroundColor: step.done ? c.brand : c.line }]}>
                  {step.done ? <CheckIcon color={c.onBrand} size={icon.xs} strokeWidth={2.5} /> : null}
                </View>
                <View style={styles.flex}>
                  <Text size="label" weight={step.current ? "bold" : "medium"} color={step.done ? "ink" : "muted"}>
                    {step.label}
                  </Text>
                  <Text size="small" color="muted">
                    {step.at ? formatTimeSA(step.at) : "Coming up"}
                  </Text>
                </View>
              </View>
            ))}
            {!progress.final ? (
              <Text size="caption" color="muted">
                The store updates this as your order moves. It changes here by itself.
              </Text>
            ) : null}
          </View>
        ) : null}

        <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.line }]}>
          <Text size="title" weight="bold">
            Items
          </Text>
          {o.lines.map((l) => (
            <View key={`${l.slug}-${l.option ?? ""}`} style={styles.row}>
              <View style={styles.flex}>
                <Text size="body" weight="semibold">
                  {l.name}
                </Text>
                <Text size="small" color="muted">{`${l.qty} × ${formatRand(l.unitPriceCents)}${l.optionLabel ? ` · ${l.optionLabel}` : ""}`}</Text>
              </View>
              <Text size="body" weight="semibold" numeric>
                {formatRand(l.qty * l.unitPriceCents)}
              </Text>
            </View>
          ))}
          <View style={[styles.row, styles.total, { borderTopColor: c.line }]}>
            <Text size="label" weight="bold">
              Total
            </Text>
            <Text size="heading" weight="bold" numeric>
              {formatRand(o.totalCents)}
            </Text>
          </View>
          <Text size="small" color="muted">{`${o.method === "collect" ? "Collect in store" : "Courier delivery"} · placed ${formatDateTimeSA(o.placedAt)}`}</Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  centre: { flex: 1, alignItems: "center", justifyContent: "center", padding: space[8] },
  body: { paddingHorizontal: space[5], gap: space[3] },
  flex: { flex: 1 },
  payRow: { marginTop: space[3], gap: space[2] },
  card: { marginTop: space[4], borderWidth: 1, borderRadius: radius.card, padding: space[5], gap: space[4] },
  step: { flexDirection: "row", alignItems: "center", gap: space[3] },
  dot: { width: space[6], height: space[6], borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", justifyContent: "space-between", gap: space[3] },
  total: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space[3] },
});
