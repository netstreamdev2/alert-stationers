import { COURIER_NAME, courierTrackingUrl } from "@alert/core/courier";
import { agoText, PARCEL_STAGES, trackingView } from "@alert/core/tracking";
import * as WebBrowser from "expo-web-browser";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, type ReactNode } from "react";
import { RefreshControl, ScrollView, Share, StyleSheet, View } from "react-native";
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, ErrorState, LoadingState, ScreenHeader } from "@/components/chrome";
import { ArrowUpRightIcon, ChevronRightIcon, RefreshIcon } from "@/components/icons";
import { ParcelRoute } from "@/components/parcel-route";
import { Press } from "@/components/press";
import { Text } from "@/components/text";
import { useOrder, useShipment } from "@/lib/orders";
import { useParcelWatch } from "@/lib/parcel-watch";
import { useNow } from "@/lib/use-now";
import { alpha, control, icon, space, tracking, useColors, type Palette } from "@/theme";

/** Where the parcel is and when it arrives: the same page as the website's, live while it's open. */
export default function TrackingScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { number } = useLocalSearchParams<{ number: string }>();
  const now = useNow(15_000);
  const order = useOrder(number);
  const courier = order.data?.method === "courier";
  const shipment = useShipment(courier ? order.data?.dbId : undefined);
  const over = Boolean(order.data?.cancelledAt) || order.data?.status === "delivered";
  const watch = useParcelWatch(number, order.data?.dbId, Boolean(shipment.data) && !over);

  if (order.isPending || (courier && shipment.isPending)) return <LoadingState label="Loading your tracking" />;
  if (order.isError) return <ErrorState error={order.error} onRetry={() => void order.refetch()} />;
  if (shipment.isError) return <ErrorState error={shipment.error} onRetry={() => void shipment.refetch()} />;

  const o = order.data;
  const parcel = shipment.data;
  if (!o || !parcel) {
    const words = !o
      ? { title: "We can't find that order", body: "Check your orders to see them all." }
      : !courier
        ? { title: "No courier for this one", body: "You're collecting this order from the store." }
        : o.cancelledAt
          ? { title: "This order was cancelled", body: "There's no parcel to track." }
          : {
              title: "Not with the courier yet",
              body: o.paidAt
                ? "We're getting your order ready. The moment the courier is booked, your parcel's journey starts here."
                : "Once your order is paid and packed, your parcel's journey starts here.",
            };
    return (
      <View style={styles.screen}>
        <ScreenHeader title="Track your parcel" back />
        <View style={styles.page}>
          <Text size="hero" weight="extrabold" display accessibilityRole="header">
            {words.title}
          </Text>
          <Text size="bodyLg" color="inkSoft">
            {words.body}
          </Text>
          <View style={styles.back}>
            <Button tone="quiet" label={o ? "See your order" : "Your orders"} onPress={() => router.replace(o ? `/orders/${o.id}` : "/account/orders")} />
          </View>
        </View>
      </View>
    );
  }

  const view = trackingView(parcel, now);
  const track = parcel.provider === "shiplogic" ? courierTrackingUrl(parcel.tracking_ref) : null;
  const next = PARCEL_STAGES[view.stage + 1];
  const tone: keyof Palette = view.tone === "held" ? "warning" : view.tone === "done" ? "success" : "pink";
  const rule = { borderColor: alpha(c.ink, 0.1) };
  const ref = parcel.tracking_ref ?? "";

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Track your parcel" back />
      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + space[10] }}
        refreshControl={
          over ? undefined : (
            <RefreshControl refreshing={watch.pulled} onRefresh={() => void watch.ask(true)} tintColor={c.pink} colors={[c.pink]} progressBackgroundColor={c.surface} />
          )
        }
      >
        <View style={[styles.page, styles.head]} accessibilityLiveRegion="polite">
          <Text size="body" weight="semibold" color={tone}>
            {view.eyebrow}
          </Text>
          <Text size="hero" weight="extrabold" display accessibilityRole="header">
            {view.headline}
          </Text>
          {view.note ? (
            <Text size="bodyLg" color="inkSoft">
              {view.note}
            </Text>
          ) : null}
        </View>

        <View style={[styles.figure, { backgroundColor: c.tintSky }]}>
          <ParcelRoute view={view} />
          <View style={styles.places}>
            <Place label="From" name={view.from ?? "Our store"} />
            <Place label="To you in" name={o.address?.city ?? ""} end />
          </View>
        </View>

        <View style={styles.page}>
          <View style={styles.stage} accessible accessibilityLabel={`Now: ${PARCEL_STAGES[view.stage]}.${next ? ` Next: ${next}.` : ""}`}>
            <Text size="label" weight="bold">
              {PARCEL_STAGES[view.stage]}
            </Text>
            {next ? <Text size="body" color="muted">{`Next: ${next}`}</Text> : null}
          </View>
          {over ? null : (
            <View style={styles.fresh}>
              <RefreshButton turning={watch.asking} onPress={() => void watch.ask(true)} />
              <Text size="small" color="muted" style={styles.flex} accessibilityLiveRegion="polite">
                {watch.asking
                  ? `Checking with ${COURIER_NAME}…`
                  : (watch.said ?? (parcel.checked_at ? `Updated ${agoText(parcel.checked_at, now)}. It updates by itself.` : "It updates by itself."))}
              </Text>
            </View>
          )}

          <Section title="The journey so far">
            {view.days.length === 0 ? (
              <Text size="bodyLg" color="muted">
                Nothing yet. The courier&rsquo;s first update shows here.
              </Text>
            ) : null}
            {view.days.map((day, d) => (
              <View key={day.day} style={d > 0 ? [styles.earlier, rule] : styles.today}>
                <Text size="body" weight="bold" accessibilityRole="header">
                  {day.day}
                </Text>
                {day.events.map((e, i) => {
                  const newest = d === 0 && i === 0;
                  return (
                    <View key={`${e.at}-${e.text}`} style={styles.event} accessible accessibilityLabel={`${e.time}. ${e.text}${e.place ? `, ${e.place}` : ""}`}>
                      <Text size="body" weight={newest ? "bold" : "regular"} color={newest ? "pink" : "muted"} numeric style={styles.time}>
                        {e.time}
                      </Text>
                      <View style={styles.flex}>
                        <Text size={newest ? "lead" : "bodyLg"} weight={newest ? "bold" : "regular"} color={newest ? "ink" : "inkSoft"}>
                          {e.text}
                        </Text>
                        {e.place ? (
                          <Text size="small" color="muted">
                            {e.place}
                          </Text>
                        ) : null}
                      </View>
                    </View>
                  );
                })}
              </View>
            ))}
          </Section>

          <Section title="Your parcel">
            <View style={styles.number}>
              <View style={styles.flex}>
                <Text size="small" color="muted">
                  Tracking number
                </Text>
                <Text size="heading" weight="extrabold" numeric selectable>
                  {ref}
                </Text>
              </View>
              <Press
                accessibilityLabel="Share the tracking number"
                onPress={() => void Share.share({ message: track ? `Parcel ${ref} with ${COURIER_NAME}: ${track}` : `Parcel ${ref} with ${COURIER_NAME}` }).catch(() => undefined)}
                style={styles.share}
              >
                <Text size="label" weight="bold" color="pink">
                  Share
                </Text>
              </Press>
            </View>
            <View style={[styles.facts, rule]}>
              <Fact term="Courier">{COURIER_NAME}</Fact>
              {parcel.service ? <Fact term="Service">{parcel.service}</Fact> : null}
              {parcel.parcels > 0 ? <Fact term="Boxes">{String(parcel.parcels)}</Fact> : null}
              {o.address ? (
                <Fact term="Going to" more={`${o.address.street}, ${o.address.suburb}, ${o.address.city}, ${o.address.postalCode}`}>
                  {o.contact.name}
                </Fact>
              ) : null}
            </View>
            {track ? (
              <Press
                accessibilityRole="link"
                accessibilityLabel={`See it on ${COURIER_NAME}`}
                accessibilityHint="Opens their tracking page"
                scaleTo={0.98}
                onPress={() => void WebBrowser.openBrowserAsync(track, { createTask: false })}
                style={[styles.link, rule]}
              >
                <Text size="label" weight="semibold" style={styles.flex}>{`See it on ${COURIER_NAME}`}</Text>
                <ArrowUpRightIcon color={c.muted} size={icon.sm} />
              </Press>
            ) : null}
            <Press accessibilityLabel="Need help with this delivery?" scaleTo={0.98} onPress={() => router.push("/account/help")} style={[styles.link, rule]}>
              <Text size="label" weight="semibold" style={styles.flex}>
                Need help with this delivery?
              </Text>
              <ChevronRightIcon color={c.muted} size={icon.sm} />
            </Press>
          </Section>
        </View>
      </ScrollView>
    </View>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const c = useColors();
  return (
    <View style={[styles.section, { borderColor: alpha(c.ink, 0.1) }]}>
      <Text size="caption" weight="extrabold" color="pink" uppercase trackingEm={tracking.label} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

function Place({ label, name, end }: { label: string; name: string; end?: boolean }) {
  return (
    <View style={styles.flexShrink} accessible accessibilityLabel={`${label} ${name}`}>
      <Text size="small" color="inkSoft" align={end ? "right" : "left"}>
        {label}
      </Text>
      <Text size="title" weight="bold" align={end ? "right" : "left"}>
        {name}
      </Text>
    </View>
  );
}

function Fact({ term, more, children }: { term: string; more?: string; children: string }) {
  const c = useColors();
  return (
    <View style={[styles.fact, { borderColor: alpha(c.ink, 0.1) }]} accessible accessibilityLabel={`${term}: ${children}${more ? `, ${more}` : ""}`}>
      <Text size="bodyLg" color="muted">
        {term}
      </Text>
      <View style={styles.flex}>
        <Text size="bodyLg" weight="semibold" align="right">
          {children}
        </Text>
        {more ? (
          <Text size="body" color="muted" align="right">
            {more}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** The two curved arrows, turning while we ask. */
function RefreshButton({ turning, onPress }: { turning: boolean; onPress: () => void }) {
  const c = useColors();
  const still = useReducedMotion();
  const turn = useSharedValue(0);
  useEffect(() => {
    if (!turning || still) return;
    turn.set(0);
    turn.set(withRepeat(withTiming(360, { duration: 900, easing: Easing.linear }), -1));
    return () => {
      cancelAnimation(turn);
      turn.set(0);
    };
  }, [turning, still, turn]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get()}deg` }] }));
  return (
    <Press accessibilityLabel="Check for updates" accessibilityState={{ busy: turning }} disabled={turning} haptic scaleTo={0.9} onPress={onPress} style={styles.refresh}>
      <Animated.View style={style}>
        <RefreshIcon color={c.ink} size={icon.sm} />
      </Animated.View>
    </Press>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  flexShrink: { flexShrink: 1 },
  page: { paddingHorizontal: space[5], gap: space[2] },
  head: { paddingTop: space[2], gap: space.half },
  back: { marginTop: space[5], alignItems: "flex-start" },
  figure: { marginTop: space[5], paddingTop: space[2], paddingBottom: space[4] },
  places: { flexDirection: "row", justifyContent: "space-between", gap: space[6], paddingHorizontal: space[5], marginTop: space[1] },
  stage: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", gap: space[2], marginTop: space[4] },
  fresh: { flexDirection: "row", alignItems: "center", gap: space[1], marginTop: -space[1] },
  refresh: { width: control.round, height: control.round, marginLeft: -space[3], alignItems: "center", justifyContent: "center" },
  section: { borderTopWidth: StyleSheet.hairlineWidth, marginTop: space[4], paddingTop: space[6], gap: space[3] },
  today: { gap: space[3] },
  earlier: { gap: space[3], borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space[4], marginTop: space[2] },
  event: { flexDirection: "row", alignItems: "baseline", gap: space[2] },
  time: { minWidth: space[12] },
  number: { flexDirection: "row", alignItems: "flex-end" },
  share: { minHeight: control.round, justifyContent: "flex-end", paddingLeft: space[4], paddingBottom: space[1] },
  facts: { borderBottomWidth: StyleSheet.hairlineWidth },
  fact: { flexDirection: "row", gap: space[6], borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: space[3] },
  link: { flexDirection: "row", alignItems: "center", gap: space[3], minHeight: control.field, borderBottomWidth: StyleSheet.hairlineWidth, paddingBottom: space[3] },
});
