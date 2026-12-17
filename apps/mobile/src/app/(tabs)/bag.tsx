import { remoteNoteText } from "@alert/core/delivery";
import { formatRand } from "@alert/core/money";
import { formatTimeSA } from "@alert/core/time";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { Button, ErrorState, Label, LoadingState, ScreenHeader } from "@/components/chrome";
import { DeliveryRows, FreeDeliveryNote } from "@/components/delivery-rows";
import { MinusIcon, PlusIcon } from "@/components/icons";
import { OrderMinimumNote } from "@/components/order-minimum";
import { Press } from "@/components/press";
import { ProductImage, tintOf } from "@/components/product-ui";
import { useTabBarClearance } from "@/components/tab-bar";
import { Text } from "@/components/text";
import { useAccount } from "@/lib/account";
import { skuNames, useBag, useBagActions, usePricedBag } from "@/lib/bag";
import { useCatalogue } from "@/lib/catalogue";
import { bagKey, useDeliveryEstimate } from "@/lib/delivery";
import { useOrderMinimum } from "@/lib/min-order";
import { control, icon, radius, space, useColors } from "@/theme";

function Stepper({ qty, max, label, onChange, busy }: { qty: number; max: number; label: string; onChange: (qty: number) => void; busy: boolean }) {
  const c = useColors();
  return (
    <View style={[styles.stepper, { borderColor: c.line, backgroundColor: c.surface }]}>
      <Press accessibilityLabel={`One fewer ${label}`} disabled={busy} onPress={() => onChange(qty - 1)} haptic scaleTo={0.85} style={styles.step}>
        <MinusIcon color={c.ink} size={icon.sm} />
      </Press>
      <Text size="label" weight="bold" numeric align="center" style={styles.qty} accessibilityLabel={`${qty} in your bag`}>
        {String(qty)}
      </Text>
      <Press accessibilityLabel={`One more ${label}`} disabled={busy || qty >= max} onPress={() => onChange(qty + 1)} haptic scaleTo={0.85} style={[styles.step, qty >= max && styles.disabled]}>
        <PlusIcon color={c.ink} size={icon.sm} />
      </Press>
    </View>
  );
}

export default function Bag() {
  const c = useColors();
  const clearance = useTabBarClearance();
  const catalogue = useCatalogue();
  const bag = useBag();
  const { account } = useAccount();
  const priced = usePricedBag(catalogue.data, bag.data);
  // Under the minimum order, checkout gives way to "keep shopping" (the server refuses it anyway).
  const minimum = useOrderMinimum(priced?.subtotalCents);
  const under = minimum !== undefined && !minimum.met;
  // Courier delivery as checkout will charge it, before the address is known (the server's answer).
  const estimate = useDeliveryEstimate(bagKey(bag.data?.lines));
  const { setQty, recheck, pending } = useBagActions();
  const [updates, setUpdates] = useState<string[]>([]);
  const [lineNotes, setLineNotes] = useState<Record<string, string>>({});

  // Opening the bag re-checks it: lapsed holds are renewed if the stock is still there.
  useFocusEffect(
    useCallback(() => {
      if (!catalogue.data) return;
      let live = true;
      void recheck(skuNames(catalogue.data)).then((messages) => {
        if (live) setUpdates(messages);
      });
      return () => {
        live = false;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps -- re-check once per visit, once the catalogue is known
    }, [catalogue.data]),
  );

  if (catalogue.isPending || bag.isPending) return <LoadingState label="Loading your bag" />;
  if (catalogue.isError) return <ErrorState error={catalogue.error} onRetry={() => void catalogue.refetch()} />;
  if (bag.isError) return <ErrorState error={bag.error} onRetry={() => void bag.refetch()} />;

  const lines = priced?.lines ?? [];

  if (lines.length === 0) {
    return (
      <View style={styles.screen}>
        <ScreenHeader title="Bag" />
        <View style={styles.empty}>
          <Label>Your bag</Label>
          <Text size="hero" weight="extrabold" display accessibilityRole="header">
            Nothing in it{" "}
            <Text accent size="hero" color="pink">
              yet.
            </Text>
          </Text>
          <Text size="bodyLg" color="muted">
            Start with your school list, or browse the aisles.
          </Text>
          <View style={styles.emptyAction}>
            <Button label="Browse the shop" onPress={() => router.navigate("/shop")} />
          </View>
        </View>
      </View>
    );
  }

  async function change(variantId: string, key: string, qty: number, before: number) {
    const result = await setQty(variantId, Math.max(qty, 0), before);
    setLineNotes((notes) => {
      const next = { ...notes };
      if (result.ok && !result.message) delete next[key];
      else next[key] = result.message ?? "";
      return next;
    });
  }

  const holds = bag.data?.holdsExpireAt;
  return (
    <View style={styles.screen}>
      <ScreenHeader title="Bag" />
      <ScrollView contentContainerStyle={{ paddingHorizontal: space[5], paddingBottom: clearance }} showsVerticalScrollIndicator={false}>
        <Text size="hero" weight="extrabold" display accessibilityRole="header">
          {`${priced?.count ?? 0} ${priced?.count === 1 ? "item" : "items"}`}
        </Text>
        {holds ? (
          <Text size="body" color="inkSoft" style={styles.hold}>
            We&rsquo;re holding these for you until{" "}
            <Text size="body" weight="bold" numeric>
              {formatTimeSA(holds)}
            </Text>
            , so nobody else can buy them first.
          </Text>
        ) : null}

        {updates.length > 0 ? (
          <View accessibilityLiveRegion="polite" style={[styles.updates, { borderColor: c.warning, backgroundColor: c.surface }]}>
            <Text size="body" weight="bold">
              We&rsquo;ve updated your bag
            </Text>
            {updates.map((u) => (
              <Text key={u} size="small" color="inkSoft">
                {u}
              </Text>
            ))}
          </View>
        ) : null}

        <View style={[styles.lines, { borderColor: c.line }]}>
          {lines.map((line) => {
            const product = catalogue.data?.bySlug.get(line.slug);
            return (
              <View key={line.key} style={[styles.line, { borderBottomColor: c.line }]}>
                <Press accessibilityLabel={`Open ${line.name}`} onPress={() => router.push(`/product/${line.slug}`)} scaleTo={0.96} style={[styles.thumb, { backgroundColor: product ? tintOf(c, product) : c.surface }]}>
                  {product ? <ProductImage product={product} src={line.image} inset={0.1} /> : null}
                </Press>
                <View style={styles.lineBody}>
                  <Text size="caption" weight="semibold" color="muted" uppercase trackingEm={0.08}>
                    {line.brand}
                  </Text>
                  <Text size="body" weight="semibold" numberOfLines={2}>
                    {line.name}
                  </Text>
                  {line.optionLabel ? (
                    <Text size="small" color="muted">
                      {line.optionLabel}
                    </Text>
                  ) : null}
                  {lineNotes[line.key] ? (
                    <Text size="small" weight="semibold" color="warning" accessibilityLiveRegion="polite">
                      {lineNotes[line.key]}
                    </Text>
                  ) : null}
                  <View style={styles.lineFoot}>
                    <Stepper qty={line.qty} max={line.maxQty} label={line.name} busy={pending} onChange={(q) => void change(line.variantId, line.key, q, line.qty)} />
                    <View style={styles.lineTotal}>
                      <Text size="label" weight="bold" numeric>
                        {formatRand(line.lineTotalCents)}
                      </Text>
                      {line.qty > 1 ? (
                        <Text size="caption" color="muted" numeric>
                          {`${formatRand(line.unitPriceCents)} each`}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                  <Press accessibilityLabel={`Remove ${line.name}`} onPress={() => void change(line.variantId, line.key, 0, line.qty)} scaleTo={0.95} style={styles.remove}>
                    <Text size="small" weight="semibold" color="muted">
                      Remove
                    </Text>
                  </Press>
                </View>
              </View>
            );
          })}
        </View>

        <View style={[styles.summary, { backgroundColor: c.surface, borderColor: c.line }]}>
          <View style={styles.row}>
            <Text size="body" color="inkSoft">
              Subtotal
            </Text>
            <Text size="body" weight="semibold" numeric>
              {formatRand(priced?.subtotalCents ?? 0)}
            </Text>
          </View>
          {estimate.data ? (
            <DeliveryRows charge={estimate.data.charge} />
          ) : (
            <View style={styles.row}>
              <Text size="body" color="inkSoft">
                Delivery
              </Text>
              <Text size="body" color="muted">
                {estimate.isError ? "At checkout" : "…"}
              </Text>
            </View>
          )}
          <Text size="caption" color="muted">
            {`Or collect in store for free.${estimate.data && remoteNoteText(estimate.data.remoteCents) ? ` ${remoteNoteText(estimate.data.remoteCents)}` : ""}`}
          </Text>
          <View style={[styles.row, styles.total, { borderTopColor: c.line }]}>
            <Text size="label" weight="bold">
              {estimate.data ? "Total" : "Total before delivery"}
            </Text>
            <Text size="heading" weight="bold" numeric>
              {formatRand((priced?.subtotalCents ?? 0) + (estimate.data?.charge.totalCents ?? 0))}
            </Text>
          </View>
          <Text size="caption" color="muted" align="right">
            Includes VAT
          </Text>
          {!under && estimate.data?.freeShortCents ? (
            <View style={[styles.minimum, { borderTopColor: c.line }]}>
              <FreeDeliveryNote
                shortCents={estimate.data.freeShortCents}
                freeFromCents={estimate.data.freeFromCents}
                charge={estimate.data.charge}
              />
            </View>
          ) : null}
          {under ? (
            <View style={[styles.minimum, { borderTopColor: c.line }]}>
              <OrderMinimumNote minimum={minimum} />
              <Press
                accessibilityLabel="Keep shopping"
                onPress={() => router.navigate("/shop")}
                haptic
                scaleTo={0.98}
                style={[styles.checkout, styles.keepShopping, { borderColor: c.lineStrong }]}
              >
                <Text size="label" weight="bold">
                  Keep shopping
                </Text>
              </Press>
            </View>
          ) : (
            <Press
              accessibilityLabel={account ? "Check out" : "Sign in to check out"}
              onPress={() => router.push(account ? "/checkout" : "/sign-in?next=/checkout")}
              haptic
              scaleTo={0.98}
              style={[styles.checkout, { backgroundColor: c.brand }]}
            >
              <Text size="label" weight="bold" color="onBrand">
                {account ? "Check out" : "Sign in to check out"}
              </Text>
            </Press>
          )}
          {account || under ? null : (
            <Text size="small" color="muted" align="center">
              We email you a code: no password. You can then track your order and ask for returns.
            </Text>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  empty: { flex: 1, justifyContent: "center", paddingHorizontal: space[6], gap: space[3] },
  emptyAction: { marginTop: space[4], alignItems: "flex-start" },
  hold: { marginTop: space[2] },
  updates: { marginTop: space[4], borderWidth: 1, borderRadius: radius.tile, padding: space[4], gap: space[1] },
  lines: { marginTop: space[5], borderTopWidth: StyleSheet.hairlineWidth },
  line: { flexDirection: "row", gap: space[4], paddingVertical: space[4], borderBottomWidth: StyleSheet.hairlineWidth },
  thumb: { width: space[16] + space[6], height: space[16] + space[6], borderRadius: radius.tile, overflow: "hidden" },
  lineBody: { flex: 1, gap: space.half },
  lineFoot: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: space[2] },
  lineTotal: { alignItems: "flex-end" },
  remove: { alignSelf: "flex-start", paddingVertical: space[1] },
  stepper: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderRadius: radius.pill, height: control.round },
  step: { width: control.round, height: control.round, alignItems: "center", justifyContent: "center" },
  disabled: { opacity: 0.35 },
  qty: { minWidth: space[6] },
  summary: { marginTop: space[6], borderWidth: 1, borderRadius: radius.card, padding: space[5], gap: space[3] },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  total: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space[3] },
  minimum: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space[4], marginTop: space[2], gap: space[2] },
  keepShopping: { borderWidth: 1 },
  checkout: { height: control.button, borderRadius: radius.pill, alignItems: "center", justifyContent: "center", marginTop: space[2] },
});
