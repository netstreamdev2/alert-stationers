import { STATUS_LABELS, orderProgress } from "@alert/core/orders";
import { formatTimeSA } from "@alert/core/time";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, ErrorState, Label, LoadingState, ScreenHeader } from "@/components/chrome";
import { CheckIcon } from "@/components/icons";
import { OrderItems } from "@/components/order-items";
import { CollectPassCard } from "@/components/collect-pass-card";
import { CourierTracking } from "@/components/courier-tracking";
import { Press } from "@/components/press";
import { ShortfallCard } from "@/components/shortfall-card";
import { Text } from "@/components/text";
import { API_ORIGIN } from "@/lib/api";
import { canCollect, shareOrderPdf } from "@/lib/collect-pass";
import { useOrder, useShipment } from "@/lib/orders";
import { openPayment, paymentFinished, usePaymentStage } from "@/lib/payment";
import { db } from "@/lib/supabase";
import { useNow } from "@/lib/use-now";
import { icon, radius, space, useColors } from "@/theme";

/** One order, tracking live: it moves on the moment the payment lands or staff update it. */
export default function OrderScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  // paying=done comes on the link back from PayFast. It only changes what this page says while it waits.
  const { number, paying } = useLocalSearchParams<{ number: string; paying?: string }>();
  const tick = useNow(5_000);
  const stage = usePaymentStage(number, tick);
  const order = useOrder(number, { confirming: stage !== null });
  const shipment = useShipment(order.data?.method === "courier" ? order.data.dbId : undefined);
  const now = tick;
  useEffect(() => {
    if (paying !== "done") return;
    paymentFinished(number);
    router.setParams({ paying: undefined });
  }, [paying, number]);
  const [payError, setPayError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const [invoiceBusy, setInvoiceBusy] = useState(false);
  const [invoiceError, setInvoiceError] = useState<string | null>(null);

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
  const confirming = awaiting && (stage === "confirming" || stage === "slow");
  const looking = awaiting && stage === "looking";
  const overdue = awaiting && stage === "overdue";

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
      await openPayment(o.id, body.payUrl);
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
          {confirming || overdue ? "Confirming payment" : STATUS_LABELS[progress.status]}
        </Text>
        {o.shortfalls.length > 0 ? (
          <ShortfallCard number={o.id} shortfalls={o.shortfalls} status={o.status} now={now || Date.parse(o.placedAt)} />
        ) : null}

        {awaiting ? (
          <Text size="bodyLg" color="inkSoft">
            {overdue
              ? "PayFast hasn't confirmed this payment yet. If they told you it went through, don't pay again: your order updates here as soon as we hear from them."
              : stage === "slow"
                ? "This is taking longer than usual. You don't need to pay again, and you can leave this page."
                : confirming
                  ? "You're done on PayFast. We're waiting for them to confirm it, which usually takes a few seconds."
                  : looking
                    ? "Checking whether a payment went through."
                    : o.failedAt
                      ? "The payment didn't go through. Nothing was charged."
                      : "Waiting for your payment. This page updates by itself once it's through."}
          </Text>
        ) : null}

        {confirming || looking ? <ActivityIndicator color={c.pink} style={styles.waiting} /> : null}

        {awaiting && !confirming && !looking ? (
          <View style={styles.payRow}>
            <Button label={opening ? "Opening…" : o.failedAt || overdue ? "Try paying again" : "Pay now"} onPress={() => void pay()} />
            {payError ? (
              <Text size="small" weight="semibold" color="error" align="center">
                {payError}
              </Text>
            ) : null}
          </View>
        ) : null}

        {canCollect(o) ? <CollectPassCard order={o} store={o.collectStore} /> : null}
        {shipment.data ? <CourierTracking shipment={shipment.data} number={o.id} now={now || Date.parse(o.placedAt)} /> : null}

        {o.paidAt ? (
          <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.line }]}>
            {progress.steps.map((step) => (
              <View
                key={step.status}
                style={styles.step}
                accessible
                accessibilityLabel={`${step.label}${step.done ? ", done" : ", coming up"}`}
              >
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

        <OrderItems order={o} shortfalls={o.shortfalls} />

        {o.paidAt ? (
          <Press
            accessibilityLabel={`Save or share the invoice for ${o.id} as a PDF`}
            onPress={() => {
              setInvoiceBusy(true);
              setInvoiceError(null);
              shareOrderPdf(o.id, "invoice")
                .catch((e: unknown) => setInvoiceError(e instanceof Error ? e.message : "Something went wrong."))
                .finally(() => setInvoiceBusy(false));
            }}
            style={[styles.invoice, { borderColor: c.line }]}
          >
            <Text size="label" weight="bold">
              {invoiceBusy ? "Getting your invoice…" : "Invoice (PDF)"}
            </Text>
            <Text size="small" color="muted">
              Save, print or send it
            </Text>
          </Press>
        ) : null}
        {invoiceError ? (
          <Text size="small" weight="semibold" color="error" accessibilityLiveRegion="polite">
            {invoiceError}
          </Text>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  centre: { flex: 1, alignItems: "center", justifyContent: "center", padding: space[8] },
  body: { paddingHorizontal: space[5], gap: space[3] },
  flex: { flex: 1 },
  waiting: { alignSelf: "flex-start", marginTop: space[3] },
  payRow: { marginTop: space[3], gap: space[2] },
  invoice: { marginTop: space[4], paddingVertical: space[4], borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, gap: space.half },
  card: { marginTop: space[4], borderWidth: 1, borderRadius: radius.card, padding: space[5], gap: space[4] },
  step: { flexDirection: "row", alignItems: "center", gap: space[3] },
  dot: { width: space[6], height: space[6], borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
});
