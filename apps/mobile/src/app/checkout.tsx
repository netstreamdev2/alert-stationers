import { deliveryAmountText, freeDeliveryText, reachText, remoteNoteText } from "@alert/core/delivery";
import { formatRand } from "@alert/core/money";
import { addressLine, openState, readyText } from "@alert/core/stores";
import {
  CHECKOUT_PAYMENT_METHODS,
  DELIVERY_OPTIONS,
  MIN_CARD_PAYMENT_CENTS,
  PAYMENT_OPTIONS,
  SA_PROVINCES,
  toLocalPhone,
  walletToApply,
  type FulfilmentMethod,
  type PaymentMethod,
} from "@alert/core/orders";
import { useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, Label, LoadingState, ScreenHeader } from "@/components/chrome";
import { FormScroll } from "@/components/form-scroll";
import { Field } from "@/components/field";
import { DeliveryRows } from "@/components/delivery-rows";
import { ChevronRightIcon, MapPinIcon } from "@/components/icons";
import { OrderMinimumNote } from "@/components/order-minimum";
import { Press } from "@/components/press";
import { Text } from "@/components/text";
import { useAccount } from "@/lib/account";
import { API_ORIGIN } from "@/lib/api";
import { useBag, usePricedBag } from "@/lib/bag";
import { useCatalogue } from "@/lib/catalogue";
import { addressKey, addressReady, bagKey, DeliveryRefused, fetchDelivery, useDeliveryCheck, useDeliveryEstimate, useSettled } from "@/lib/delivery";
import { useOrderMinimum } from "@/lib/min-order";
import { openPayment } from "@/lib/payment";
import { useProfile } from "@/lib/profile";
import { useChosenStore, useStores, type Store } from "@/lib/stores";
import { db } from "@/lib/supabase";
import { useNow } from "@/lib/use-now";
import { useWallet } from "@/lib/wallet";
import { control, icon, radius, space, useColors } from "@/theme";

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
 * The wallet, offered where the shopper chooses how to pay: money they already have, worth spending.
 * One big green button takes it off the order; once used, it says so and can be undone. The amount
 * previews walletToApply; the server decides when it places the order.
 */
function WalletOffer({
  balanceCents,
  totalCents,
  applyCents,
  using,
  onChange,
}: {
  balanceCents: number;
  totalCents: number;
  applyCents: number;
  using: boolean;
  onChange: (using: boolean) => void;
}) {
  const c = useColors();
  if (balanceCents <= 0 || applyCents <= 0) return null;
  const stays = balanceCents - applyCents;
  const coversAll = applyCents === totalCents;
  const heldBack = applyCents < Math.min(balanceCents, totalCents);
  const label = using
    ? "Keep it in my wallet instead"
    : coversAll
      ? `Pay with my wallet · ${formatRand(applyCents)}`
      : `Use ${formatRand(applyCents)} off this order`;
  return (
    <View style={[styles.offer, { backgroundColor: c.tintSage }]} accessibilityLiveRegion="polite">
      {using ? (
        <>
          <Text size="label" weight="extrabold">
            {coversAll ? "Your wallet pays for all of it" : `${formatRand(applyCents)} off this order`}
          </Text>
          <Text size="small" color="inkSoft">
            {heldBack
              ? `Card payments start at ${formatRand(MIN_CARD_PAYMENT_CENTS)}, so ${formatRand(stays)} stays in your wallet.`
              : stays > 0
                ? `Paid from your wallet. ${formatRand(stays)} stays in it for next time.`
                : coversAll
                  ? "No card needed."
                  : "Paid from your wallet."}
          </Text>
        </>
      ) : (
        <>
          <Text size="label" weight="extrabold">{`You have ${formatRand(balanceCents)} to spend`}</Text>
          <Text size="small" color="inkSoft">
            It&rsquo;s sitting in your wallet. Take it off this order.
          </Text>
        </>
      )}
      <Press
        accessibilityRole="button"
        accessibilityState={{ selected: using }}
        accessibilityLabel={label}
        onPress={() => onChange(!using)}
        haptic
        scaleTo={0.97}
        style={[
          styles.offerButton,
          using ? { borderWidth: 1, borderColor: c.success, backgroundColor: c.paper } : { backgroundColor: c.success },
        ]}
      >
        <Text size="label" weight="bold" color={using ? "success" : "paper"}>
          {label}
        </Text>
      </Press>
    </View>
  );
}

/** The store a collection comes from: the chosen one (tap to change), or a prompt to choose. */
function CollectFrom({ store, error }: { store: Store | null; error?: string }) {
  const c = useColors();
  const now = useNow();
  const open = store ? openState(store.collectHours, now) : null;
  return (
    <View style={styles.section}>
      <Label>Collect from</Label>
      <Press
        accessibilityLabel={store ? `Collecting from ${store.name}. Change store` : "Choose a store to collect from"}
        accessibilityHint="Opens the stores on a map, nearest first"
        onPress={() => router.push("/collect")}
        haptic
        scaleTo={0.98}
        style={[
          styles.choice,
          styles.store,
          { backgroundColor: c.surface, borderColor: error ? c.error : store ? c.ink : c.line, borderWidth: store || error ? 2 : 1 },
        ]}
      >
        <MapPinIcon color={c.pink} size={icon.md} />
        {store && open ? (
          <View style={styles.storeText}>
            <Text size="label" weight="bold" numberOfLines={2}>
              {store.name}
            </Text>
            <Text size="small" color="muted" numberOfLines={1}>
              {addressLine(store)}
            </Text>
            <Text size="small" weight="semibold" color={open.open ? "success" : "inkSoft"}>
              {`${open.text} · ${readyText(store.readyHours)}`}
            </Text>
          </View>
        ) : (
          <View style={styles.storeText}>
            <Text size="label" weight="bold">
              Choose a store
            </Text>
            <Text size="small" color="muted">
              See them on a map, closest first, with hours and the way there.
            </Text>
          </View>
        )}
        <Text size="body" weight="bold" color="pink">
          {store ? "Change" : ""}
        </Text>
        {store ? null : <ChevronRightIcon color={c.muted} size={icon.sm} />}
      </Press>
      {error ? (
        <Text size="small" weight="semibold" color="error" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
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
  const wallet = useWallet(Boolean(account));
  const queryClient = useQueryClient();
  const stores = useStores();
  const [chosenId] = useChosenStore();
  // A store switched off since it was chosen no longer counts as chosen.
  const store = stores.data?.find((s) => s.id === chosenId) ?? null;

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
  const [useWalletOn, setUseWallet] = useState(false);
  const minimum = useOrderMinimum(priced?.subtotalCents);

  // Delivery is the server's answer: the bag's estimate, then the courier's for the address once it's
  // complete and the shopper pauses typing. An answer for an address since changed doesn't count.
  const bagNow = bagKey(bag.data?.lines);
  const estimate = useDeliveryEstimate(bagNow);
  const typed = { street, suburb, city, province, postalCode };
  const typedKey = method === "courier" && addressReady(typed) ? JSON.stringify(typed) : null;
  const settledKey = useSettled(typedKey, 700);
  const settledAddress = settledKey !== null && settledKey === typedKey ? (JSON.parse(settledKey) as typeof typed) : null;
  const check = useDeliveryCheck(settledAddress, account ? bagNow : null);
  const fresh = settledAddress && check.data?.check ? check.data : null;

  useEffect(() => {
    if (ready && !account) router.replace("/sign-in?next=/checkout");
  }, [ready, account]);

  if (!ready || !account || catalogue.isPending || bag.isPending || profile.isPending) return <LoadingState label="Loading checkout" />;

  // Under the minimum order there's nothing to fill in yet: say how far off it is, and go back.
  if (minimum && !minimum.met) {
    return (
      <View style={styles.screen}>
        <ScreenHeader title="Checkout" back />
        <View style={[styles.body, styles.minimum]}>
          <OrderMinimumNote minimum={minimum} />
          <View style={styles.minimumActions}>
            <Button label="Keep shopping" onPress={() => router.navigate("/shop")} />
            <Button label="Back to your bag" tone="quiet" onPress={() => router.navigate("/bag")} />
          </View>
        </View>
      </View>
    );
  }

  const name = typedName ?? profile.data?.fullName ?? "";
  const phone = typedPhone ?? toLocalPhone(profile.data?.phone);

  const subtotal = priced?.subtotalCents ?? 0;
  const courierCharge = fresh?.charge ?? estimate.data?.charge ?? null;
  // Unknown until the server answers; checkout waits for it.
  const delivery = method === "courier" ? (courierCharge?.totalCents ?? null) : 0;
  const total = subtotal + (delivery ?? 0);
  const checking = typedKey !== null && (typedKey !== settledKey || check.isFetching);
  const checkProblem = typedKey !== null && check.error instanceof DeliveryRefused ? check.error.message : null;
  const reachNote = fresh?.check ? reachText(fresh.check.reach, fresh.charge.remoteCents) : null;
  const freeNudge =
    estimate.data && courierCharge ? freeDeliveryText(estimate.data.freeShortCents, estimate.data.freeFromCents, courierCharge) : null;
  const remoteNote = !fresh && estimate.data ? remoteNoteText(estimate.data.remoteCents) : null;
  // A preview: the server reads the balance again and decides when it places the order.
  const walletCents = wallet.data?.balanceCents ?? 0;
  const walletOffer = walletToApply(total, walletCents);
  const fromWallet = useWalletOn ? walletOffer : 0;
  const toPay = total - fromWallet;

  async function placeOrder() {
    if (method === "collect" && !store) {
      setFields({ storeId: "Choose a store to collect from" });
      setError(null);
      return;
    }
    if (method === "courier" && delivery === null) {
      setError("Still working out delivery. Try again in a moment.");
      return;
    }
    setBusy(true);
    setError(null);
    setFields({});
    try {
      const { data } = await db.auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error("Sign in again to check out.");
      let sealed = fresh?.check?.token;
      if (method === "courier" && !sealed && addressReady(typed)) {
        // Ask first, so any surcharge is on screen before the shopper is asked to pay it.
        const answer = await queryClient.fetchQuery({
          queryKey: ["delivery-check", bagNow, addressKey(typed)],
          queryFn: ({ signal }) => fetchDelivery(typed, signal),
          staleTime: 10 * 60_000,
        });
        if (answer.charge.totalCents !== delivery) {
          setError(`Delivery to this address is ${formatRand(answer.charge.totalCents)}. Check your total, then continue.`);
          return;
        }
        sealed = answer.check?.token;
      }
      const details = {
        method,
        payment,
        contact: { name, phone },
        useWallet: fromWallet > 0,
        ...(method === "courier" ? { address: typed, expectedDeliveryCents: delivery, ...(sealed ? { deliveryCheck: sealed } : {}) } : {}),
        ...(method === "collect" && store ? { storeId: store.id } : {}),
      };
      const response = await fetch(`${API_ORIGIN}/api/v1/checkout`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ details }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        number?: string;
        paid?: boolean;
        payUrl?: string;
        error?: string;
        fields?: Record<string, string>;
        delivery?: unknown;
      };
      if (!response.ok || !body.number || (!body.paid && !body.payUrl)) {
        // Delivery changed since it was shown (prices or the bag): fetch the new figure to show.
        if (body.delivery) {
          void queryClient.invalidateQueries({ queryKey: ["delivery"] });
          void queryClient.invalidateQueries({ queryKey: ["delivery-check"] });
        }
        setFields(body.fields ?? {});
        setError(body.error ?? "We couldn't place your order. Nothing was charged.");
        return;
      }
      void queryClient.invalidateQueries({ queryKey: ["profile"] });
      void queryClient.invalidateQueries({ queryKey: ["wallet"] });
      router.replace({ pathname: "/orders/[number]", params: { number: body.number } });
      // Paid in full from the wallet: nothing left to pay.
      if (body.paid || !body.payUrl) return;
      await openPayment(body.number, body.payUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Checkout" back />
      <FormScroll style={styles.body} paddingBottom={insets.bottom + space[10]}>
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
              detail={`${DELIVERY_OPTIONS[m].detail} · ${m === "collect" ? "Free" : courierCharge ? deliveryAmountText(courierCharge.totalCents) : "…"}`}
              selected={method === m}
              onPress={() => setMethod(m)}
            />
          ))}
          {method === "courier" && freeNudge ? (
            <Text size="small" weight="semibold" color="pink">
              {`${freeNudge.title}.`}
            </Text>
          ) : null}
        </View>

        {method === "collect" ? <CollectFrom store={store} error={fields.storeId} /> : null}

        <View style={styles.section}>
          <Label>Your details</Label>
          <Field
            label="Full name"
            value={name}
            onChangeText={setName}
            autoComplete="name"
            textContentType="name"
            error={fields["contact.name"]}
          />
          <Field
            label="Mobile number"
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            autoComplete="tel"
            textContentType="telephoneNumber"
            hint="For delivery updates"
            error={fields["contact.phone"]}
          />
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
            <Field
              label="Street address"
              value={street}
              onChangeText={setStreet}
              autoComplete="street-address"
              error={fields["address.street"]}
            />
            <Field label="Suburb" value={suburb} onChangeText={setSuburb} error={fields["address.suburb"]} />
            <Field
              label="City or town"
              value={city}
              onChangeText={setCity}
              autoComplete="postal-address-locality"
              error={fields["address.city"]}
            />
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
            <Field
              label="Postal code"
              value={postalCode}
              onChangeText={(v) => setPostalCode(v.replace(/\D/g, "").slice(0, 4))}
              keyboardType="number-pad"
              autoComplete="postal-code"
              error={fields["address.postalCode"]}
            />
            {checking || checkProblem || reachNote ? (
              <Text
                size="small"
                weight={checkProblem ? "semibold" : "regular"}
                color={checkProblem ? "error" : checking ? "muted" : "inkSoft"}
                accessibilityLiveRegion="polite"
              >
                {checking ? "Checking delivery to this address…" : (checkProblem ?? reachNote)}
              </Text>
            ) : null}
          </View>
        ) : null}

        <View style={styles.section}>
          <Label>Payment</Label>
          {CHECKOUT_PAYMENT_METHODS.map((p) => (
            <Choice
              key={p}
              label={PAYMENT_OPTIONS[p].label}
              detail={PAYMENT_OPTIONS[p].detail}
              selected={payment === p}
              onPress={() => setPayment(p)}
            />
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
          {method === "courier" && courierCharge ? (
            <DeliveryRows charge={courierCharge} />
          ) : (
            <View style={styles.row}>
              <Text size="body" color="inkSoft">
                {method === "collect" ? "Collection" : "Delivery"}
              </Text>
              <Text size="body" weight="semibold" numeric>
                {method === "collect" ? "Free" : "…"}
              </Text>
            </View>
          )}
          {method === "courier" && remoteNote ? (
            <Text size="caption" color="muted">
              {remoteNote}
            </Text>
          ) : null}
          {fromWallet > 0 ? (
            <View style={styles.row}>
              <Text size="body" weight="semibold" color="success">
                From your wallet
              </Text>
              <Text size="body" weight="semibold" color="success" numeric>
                {`−${formatRand(fromWallet)}`}
              </Text>
            </View>
          ) : null}
          <WalletOffer balanceCents={walletCents} totalCents={total} applyCents={walletOffer} using={useWalletOn} onChange={setUseWallet} />
          <View style={[styles.row, styles.total, { borderTopColor: c.line }]}>
            <Text size="label" weight="bold">
              {fromWallet > 0 ? "To pay" : "Total"}
            </Text>
            <View style={styles.totalValue}>
              {fromWallet > 0 ? (
                <Text size="body" weight="semibold" color="muted" numeric strike accessibilityLabel={`was ${formatRand(total)}`}>
                  {formatRand(total)}
                </Text>
              ) : null}
              <Text size="heading" weight="bold" numeric>
                {formatRand(toPay)}
              </Text>
            </View>
          </View>
        </View>

        {error ? (
          <Text size="body" weight="semibold" color="error" accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : null}
        <Button
          label={
            busy
              ? "Placing your order…"
              : toPay === 0
                ? `Pay with my wallet · ${formatRand(total)}`
                : `Continue to payment · ${formatRand(toPay)}`
          }
          onPress={() => void placeOrder()}
        />
      </FormScroll>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { paddingHorizontal: space[5], gap: space[3] },
  section: { marginTop: space[5], gap: space[3] },
  choice: { borderRadius: radius.tile, padding: space[4], gap: space.half },
  email: { gap: space.half },
  store: { flexDirection: "row", alignItems: "center", gap: space[3] },
  storeText: { flex: 1, gap: space.half },
  chips: { gap: space[2] },
  chip: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: space[4], paddingVertical: space[2] },
  summary: { marginTop: space[5], borderWidth: 1, borderRadius: radius.card, padding: space[5], gap: space[3] },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  total: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space[3] },
  totalValue: { flexDirection: "row", alignItems: "baseline", gap: space[2] },
  minimum: { marginTop: space[6], gap: space[6] },
  minimumActions: { gap: space[3], alignItems: "flex-start" },
  offer: { borderRadius: radius.tile, padding: space[4], gap: space.half },
  offerButton: { marginTop: space[3], height: control.button, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
});
