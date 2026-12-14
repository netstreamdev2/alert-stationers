import { formatRand } from "@alert/core/money";
import { CHECKOUT_PAYMENT_METHODS, DELIVERY_OPTIONS, PAYMENT_OPTIONS, SA_PROVINCES, deliveryFeeCents, toLocalPhone, type FulfilmentMethod, type PaymentMethod } from "@alert/core/orders";
import { useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, Label, LoadingState, ScreenHeader } from "@/components/chrome";
import { Field } from "@/components/field";
import { Press } from "@/components/press";
import { Text } from "@/components/text";
import { useAccount } from "@/lib/account";
import { API_ORIGIN } from "@/lib/api";
import { useBag, usePricedBag } from "@/lib/bag";
import { useCatalogue } from "@/lib/catalogue";
import { useProfile } from "@/lib/profile";
import { db } from "@/lib/supabase";
import { radius, space, useColors } from "@/theme";

function Choice({ label, detail, selected, onPress }: { label: string; detail: string; selected: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Press
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={`${label}, ${detail}`}
      onPress={onPress}
      haptic
      scaleTo={0.98}
      style={[styles.choice, { borderColor: selected ? c.ink : c.line, backgroundColor: c.surface, borderWidth: selected ? 2 : 1 }]}
    >
      <Text size="label" weight="bold">
        {label}
      </Text>
      <Text size="small" color="muted">
        {detail}
      </Text>
    </Press>
  );
}

/**
 * The app's checkout. It collects how and where to deliver; the store's server re-checks the held
 * bag, prices it and creates the order, then the shopper pays on the payment page and comes back
 * to the order, which updates live. Order emails go to the signed-in account's address; name and
 * mobile start from the profile, which the server updates with each order.
 */
export default function Checkout() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { account, ready } = useAccount();
  const catalogue = useCatalogue();
  const bag = useBag();
  const priced = usePricedBag(catalogue.data, bag.data);
  const profile = useProfile();
  const queryClient = useQueryClient();

  const [method, setMethod] = useState<FulfilmentMethod>("collect");
  const [payment, setPayment] = useState<PaymentMethod>("payfast");
  // null until the shopper types: until then the saved profile shows through.
  const [typedName, setName] = useState<string | null>(null);
  const [typedPhone, setPhone] = useState<string | null>(null);
  const [street, setStreet] = useState("");
  const [suburb, setSuburb] = useState("");
  const [city, setCity] = useState("");
  const [province, setProvince] = useState<(typeof SA_PROVINCES)[number]>("Gauteng");
  const [postalCode, setPostalCode] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (ready && !account) router.replace("/sign-in?next=/checkout");
  }, [ready, account]);

  if (!ready || !account || catalogue.isPending || bag.isPending || profile.isPending) return <LoadingState label="Loading checkout" />;

  const name = typedName ?? profile.data?.fullName ?? "";
  const phone = typedPhone ?? toLocalPhone(profile.data?.phone);

  const subtotal = priced?.subtotalCents ?? 0;
  const delivery = deliveryFeeCents(method, subtotal);

  async function placeOrder() {
    setBusy(true);
    setError(null);
    setFields({});
    try {
      const { data } = await db.auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error("Sign in again to check out.");
      const details = {
        method,
        payment,
        contact: { name, phone },
        ...(method === "courier" ? { address: { street, suburb, city, province, postalCode } } : {}),
      };
      const response = await fetch(`${API_ORIGIN}/api/v1/checkout`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ details }),
      });
      const body = (await response.json().catch(() => ({}))) as { number?: string; payUrl?: string; error?: string; fields?: Record<string, string> };
      if (!response.ok || !body.number || !body.payUrl) {
        setFields(body.fields ?? {});
        setError(body.error ?? "We couldn't place your order. Nothing was charged.");
        return;
      }
      void queryClient.invalidateQueries({ queryKey: ["profile"] });
      router.replace({ pathname: "/orders/[number]", params: { number: body.number } });
      await WebBrowser.openBrowserAsync(body.payUrl, { presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET, createTask: false });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScreenHeader title="Checkout" back />
      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + space[10] }]} keyboardShouldPersistTaps="handled">
        <Text size="hero" weight="extrabold" display accessibilityRole="header">
          Almost{" "}
          <Text accent size="hero" color="pink">
            yours.
          </Text>
        </Text>

        <View style={styles.section}>
          <Label>Delivery or collection</Label>
          {(Object.keys(DELIVERY_OPTIONS) as FulfilmentMethod[]).map((m) => (
            <Choice
              key={m}
              label={DELIVERY_OPTIONS[m].label}
              detail={`${DELIVERY_OPTIONS[m].detail} · ${deliveryFeeCents(m, subtotal) === 0 ? "Free" : formatRand(deliveryFeeCents(m, subtotal))}`}
              selected={method === m}
              onPress={() => setMethod(m)}
            />
          ))}
        </View>

        <View style={styles.section}>
          <Label>Your details</Label>
          <Field label="Full name" value={name} onChangeText={setName} autoComplete="name" textContentType="name" error={fields["contact.name"]} />
          <Field label="Mobile number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" hint="For delivery updates" error={fields["contact.phone"]} />
          <View style={styles.email}>
            <Text size="small" weight="bold">
              Email
            </Text>
            <Text size="small" color="muted" numberOfLines={1}>
              {account.email}
            </Text>
          </View>
        </View>

        {method === "courier" ? (
          <View style={styles.section}>
            <Label>Delivery address</Label>
            <Field label="Street address" value={street} onChangeText={setStreet} autoComplete="street-address" error={fields["address.street"]} />
            <Field label="Suburb" value={suburb} onChangeText={setSuburb} error={fields["address.suburb"]} />
            <Field label="City or town" value={city} onChangeText={setCity} autoComplete="postal-address-locality" error={fields["address.city"]} />
            <Text size="small" weight="semibold">
              Province
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
              {SA_PROVINCES.map((p) => (
                <Press
                  key={p}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: province === p }}
                  accessibilityLabel={p}
                  onPress={() => setProvince(p)}
                  style={[styles.chip, { backgroundColor: province === p ? c.ink : c.surface, borderColor: c.line }]}
                >
                  <Text size="small" weight="semibold" color={province === p ? "paper" : "ink"}>
                    {p}
                  </Text>
                </Press>
              ))}
            </ScrollView>
            <Field label="Postal code" value={postalCode} onChangeText={(v) => setPostalCode(v.replace(/\D/g, "").slice(0, 4))} keyboardType="number-pad" autoComplete="postal-code" error={fields["address.postalCode"]} />
          </View>
        ) : null}

        <View style={styles.section}>
          <Label>Payment</Label>
          {CHECKOUT_PAYMENT_METHODS.map((p) => (
            <Choice key={p} label={PAYMENT_OPTIONS[p].label} detail={PAYMENT_OPTIONS[p].detail} selected={payment === p} onPress={() => setPayment(p)} />
          ))}
          <Text size="small" color="muted">
            You&rsquo;ll pay on a secure payment page. Card details never touch our servers.
          </Text>
        </View>

        <View style={[styles.summary, { backgroundColor: c.surface, borderColor: c.line }]}>
          <View style={styles.row}>
            <Text size="body" color="inkSoft">{`Subtotal (${priced?.count ?? 0} items)`}</Text>
            <Text size="body" weight="semibold" numeric>
              {formatRand(subtotal)}
            </Text>
          </View>
          <View style={styles.row}>
            <Text size="body" color="inkSoft">
              {method === "collect" ? "Collection" : "Delivery"}
            </Text>
            <Text size="body" weight="semibold" numeric>
              {delivery === 0 ? "Free" : formatRand(delivery)}
            </Text>
          </View>
          <View style={[styles.row, styles.total, { borderTopColor: c.line }]}>
            <Text size="label" weight="bold">
              Total
            </Text>
            <Text size="heading" weight="bold" numeric>
              {formatRand(subtotal + delivery)}
            </Text>
          </View>
        </View>

        {error ? (
          <Text size="body" weight="semibold" color="error" accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : null}
        <Button label={busy ? "Placing your order…" : `Continue to payment · ${formatRand(subtotal + delivery)}`} onPress={() => void placeOrder()} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { paddingHorizontal: space[5], gap: space[3] },
  section: { marginTop: space[5], gap: space[3] },
  choice: { borderRadius: radius.tile, padding: space[4], gap: space.half },
  email: { gap: space.half },
  chips: { gap: space[2] },
  chip: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: space[4], paddingVertical: space[2] },
  summary: { marginTop: space[5], borderWidth: 1, borderRadius: radius.card, padding: space[5], gap: space[3] },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  total: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space[3] },
});
