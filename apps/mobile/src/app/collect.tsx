import {
  addressLine,
  byDistance,
  distanceKm,
  formatKm,
  formatMinutes,
  formatPhone,
  holdText,
  openState,
  readyText,
  saClock,
  weekHours,
  type DayHours,
  type Point,
} from "@alert/core/stores";
import { router } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, BackHandler, FlatList, Linking, Platform, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import Animated, { FadeIn, SlideInDown, SlideOutDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BackButton, Button, ErrorState, Label, LoadingState } from "@/components/chrome";
import { CheckIcon, ChevronRightIcon, MapPinIcon } from "@/components/icons";
import { Press } from "@/components/press";
import { StoreMapView, type MapInsets, type MapStore } from "@/components/store-map-view";
import { Text } from "@/components/text";
import { drawerStyles } from "@/components/item-drawer";
import { useNow } from "@/lib/use-now";
import { canRouteFrom, useChosenStore, useMyLocation, useStoreRoute, useStores, type LocationState, type Store } from "@/lib/stores";
import { control, icon, motion, radius, space, tracking, useColors } from "@/theme";

const SIDE = space[5];

type Listed = Store & { km: number | null };

/**
 * Choosing the store to collect from: the stores on a map in our colours and in a list, nearest
 * first when the shopper shares where they are. Tapping one (in the list or on the map) opens its
 * drawer: the way there by road drawn in pink with the distance and driving time, when it's open,
 * how soon orders are ready and how long they're kept, and "Collect here".
 */
export default function CollectStore() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const stores = useStores();
  const { state: location, ask } = useMyLocation();
  const [chosen, choose] = useChosenStore();
  const [open, setOpen] = useState<string | null>(null);
  const now = useNow();

  const me = location.status === "found" ? location.point : null;
  const listed: Listed[] = useMemo(() => {
    const all = stores.data ?? [];
    return me ? byDistance(all, me) : all.map((s) => ({ ...s, km: null }));
  }, [stores.data, me]);
  const nearestId = me && listed.length > 1 ? listed[0]!.id : null;
  const current = listed.find((s) => s.id === open) ?? null;
  const route = useStoreRoute(current?.id ?? null, me);

  // Android's back button closes the drawer before it leaves the screen.
  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      setOpen(null);
      return true;
    });
    return () => sub.remove();
  }, [open]);

  const mapHeight = Math.round(height * 0.42);
  const overlap = space[6];
  const pins: MapStore[] = useMemo(() => listed.map((s) => ({ id: s.id, lat: s.lat, lng: s.lng, label: s.name })), [listed]);
  const mapInsets: MapInsets = useMemo(
    () => ({ top: insets.top + control.round + space[3], bottom: overlap + space[6], left: space[6], right: space[6], covered: overlap }),
    [insets.top, overlap],
  );

  function collectHere(id: string) {
    choose(id);
    if (router.canGoBack()) router.back();
    else router.replace("/checkout");
  }

  return (
    <View style={[styles.screen, { backgroundColor: c.paper }]}>
      <View style={{ height: mapHeight }}>
        <StoreMapView
          stores={pins}
          selected={open}
          me={me}
          route={route.data?.line ?? null}
          insets={mapInsets}
          onSelect={(id) => setOpen(id)}
        />
        <View style={[styles.back, { top: insets.top + space[2] }]}>
          <BackButton frosted />
        </View>
      </View>

      <View style={[styles.listArea, { marginTop: -overlap, backgroundColor: c.paper }]}>
        {stores.isPending ? (
          <LoadingState label="Loading stores" />
        ) : stores.isError ? (
          <ErrorState error={stores.error} onRetry={() => void stores.refetch()} />
        ) : (
          <FlatList
            data={listed}
            keyExtractor={(s) => s.id}
            contentContainerStyle={{ paddingBottom: insets.bottom + space[8] }}
            ListHeaderComponent={<ListHead count={listed.length} location={location} onAsk={() => void ask()} />}
            ListEmptyComponent={<NoStores />}
            ItemSeparatorComponent={() => <View style={[styles.rule, { backgroundColor: c.line }]} />}
            renderItem={({ item }) => (
              <StoreRow store={item} now={now} nearest={item.id === nearestId} chosen={item.id === chosen} onPress={() => setOpen(item.id)} />
            )}
          />
        )}
      </View>

      {current ? (
        <StoreDrawer
          key={current.id}
          store={current}
          now={now}
          nearest={current.id === nearestId}
          me={me}
          location={location}
          route={route}
          top={mapHeight - overlap}
          onAsk={() => void ask()}
          onClose={() => setOpen(null)}
          onCollect={() => collectHere(current.id)}
        />
      ) : null}
    </View>
  );
}

function ListHead({ count, location, onAsk }: { count: number; location: LocationState; onAsk: () => void }) {
  const c = useColors();
  return (
    <View style={styles.head}>
      <View style={[drawerStyles.handle, { backgroundColor: c.lineStrong }]} />
      <Text size="hero" weight="extrabold" display accessibilityRole="header">
        Collect{" "}
        <Text accent size="hero" color="pink">
          in store.
        </Text>
      </Text>
      <Text size="bodyLg" color="muted">
        Free, and no waiting in for a courier. Choose the store that suits you.
      </Text>
      {location.status === "checking" ? (
        <View style={styles.locating} accessibilityLiveRegion="polite">
          <ActivityIndicator size="small" color={c.pink} />
          <Text size="body" color="muted">
            Finding the stores closest to you…
          </Text>
        </View>
      ) : location.status === "found" ? null : (
        <Press
          accessibilityLabel={
            location.status === "denied" && !location.canAsk ? "Turn on location in Settings to see your closest store" : "Use my location to see my closest store"
          }
          onPress={onAsk}
          haptic
          style={[styles.locate, { borderColor: c.line }]}
        >
          <MapPinIcon color={c.pink} size={icon.md} />
          <View style={styles.flex}>
            <Text size="label" weight="bold">
              {location.status === "unavailable" ? "Try finding me again" : "Show my closest store"}
            </Text>
            <Text size="small" color="muted">
              {location.status === "unavailable"
                ? "We couldn’t tell where you are just now."
                : location.status === "denied" && !location.canAsk
                  ? "Location is off for this app. Turn it on in Settings."
                  : "We use your location only to sort the stores and show the way. It isn’t stored."}
            </Text>
          </View>
          <ChevronRightIcon color={c.muted} size={icon.sm} />
        </Press>
      )}
      {count > 0 ? <Label>{location.status === "found" ? "Nearest first" : `${count} ${count === 1 ? "store" : "stores"}`}</Label> : null}
    </View>
  );
}

function NoStores() {
  return (
    <View style={styles.empty}>
      <Text size="title" weight="bold" align="center">
        No stores are taking collections right now
      </Text>
      <Text size="body" color="muted" align="center">
        You can still have your order delivered.
      </Text>
      <Button label="Back to checkout" tone="quiet" onPress={() => router.back()} />
    </View>
  );
}

function StoreRow({ store, now, nearest, chosen, onPress }: { store: Listed; now: number; nearest: boolean; chosen: boolean; onPress: () => void }) {
  const c = useColors();
  const state = openState(store.hours, now);
  const distance = store.km !== null ? formatKm(store.km) : null;
  return (
    <Press
      accessibilityLabel={[store.name, distance ? `${distance} away` : null, nearest ? "nearest" : null, state.text, chosen ? "chosen" : null]
        .filter(Boolean)
        .join(", ")}
      accessibilityHint="Shows the way there, hours and collection details"
      onPress={onPress}
      scaleTo={0.99}
      style={styles.row}
    >
      <View style={styles.flex}>
        {nearest || chosen ? (
          <View style={styles.rowTags}>
            {nearest ? (
              <Text size="caption" weight="extrabold" color="pink" uppercase trackingEm={tracking.label}>
                Nearest
              </Text>
            ) : null}
            {chosen ? (
              <View style={styles.chosen}>
                <CheckIcon color={c.success} size={icon.sm} />
                <Text size="caption" weight="extrabold" color="success" uppercase trackingEm={tracking.label}>
                  Your store
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}
        <Text size="label" weight="bold" numberOfLines={2}>
          {store.name}
        </Text>
        <Text size="small" color="muted" numberOfLines={1}>
          {addressLine(store)}
        </Text>
        <Text size="small" weight="semibold" color={state.open ? "success" : "inkSoft"}>
          {state.text}
        </Text>
      </View>
      <View style={styles.rowEnd}>
        {distance ? (
          <Text size="label" weight="extrabold" numeric>
            {distance}
          </Text>
        ) : null}
        <ChevronRightIcon color={c.muted} size={icon.sm} />
      </View>
    </Press>
  );
}

function StoreDrawer({
  store,
  now,
  nearest,
  me,
  location,
  route,
  top,
  onAsk,
  onClose,
  onCollect,
}: {
  store: Listed;
  now: number;
  nearest: boolean;
  me: Point | null;
  location: LocationState;
  route: ReturnType<typeof useStoreRoute>;
  top: number;
  onAsk: () => void;
  onClose: () => void;
  onCollect: () => void;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const open = openState(store.hours, now);
  const collect = openState(store.collectHours, now);
  const sameHours = JSON.stringify(store.hours) === JSON.stringify(store.collectHours);
  const today = saClock(now).weekday;

  const directions = () => {
    const at = `${store.lat},${store.lng}`;
    const url = Platform.OS === "ios" ? `https://maps.apple.com/?daddr=${at}` : `https://www.google.com/maps/dir/?api=1&destination=${at}`;
    void Linking.openURL(url);
  };

  return (
    <Animated.View
      entering={SlideInDown.duration(motion.duration.base)}
      exiting={SlideOutDown.duration(motion.duration.quick)}
      style={[styles.drawer, { top, backgroundColor: c.paper, borderColor: c.line }]}
      accessibilityViewIsModal
    >
      <View style={[drawerStyles.handle, { backgroundColor: c.lineStrong }]} />
      <View style={styles.drawerHead}>
        <View style={styles.flex}>
          <Text size="caption" weight="extrabold" color="pink" uppercase trackingEm={tracking.label}>
            {nearest ? "Your nearest store" : "Collect from"}
          </Text>
          <Text size="heading" weight="extrabold" display accessibilityRole="header">
            {store.name}
          </Text>
          <Text size="body" color="muted">
            {addressLine(store)}
          </Text>
        </View>
        <Press accessibilityLabel="Close" onPress={onClose} style={drawerStyles.close}>
          <Text size="label" weight="bold" color="inkSoft">
            Close
          </Text>
        </Press>
      </View>

      <ScrollView contentContainerStyle={styles.drawerBody}>
        <WayThere store={store} me={me} location={location} route={route} onAsk={onAsk} />

        <View style={styles.actions}>
          <Press accessibilityLabel={`Directions to ${store.name} in your maps app`} onPress={directions} style={[styles.action, { borderColor: c.line }]}>
            <Text size="body" weight="bold">
              Directions
            </Text>
          </Press>
          <Press
            accessibilityLabel={`Call ${store.name}, ${formatPhone(store.phone)}`}
            onPress={() => void Linking.openURL(`tel:${store.phone}`)}
            style={[styles.action, { borderColor: c.line }]}
          >
            <Text size="body" weight="bold" numeric>
              {`Call ${formatPhone(store.phone)}`}
            </Text>
          </Press>
        </View>

        <View style={styles.block}>
          <Label>Collecting your order</Label>
          <Fact title={readyText(store.readyHours)} body="We’ll tell you as soon as it’s ready to collect." />
          <Fact title={holdText(store.holdDays)} body="Come in any time during collection hours, with your order number." />
          {store.collectNote ? <Fact title="When you get there" body={store.collectNote} /> : null}
        </View>

        <View style={styles.block}>
          <View style={styles.hoursHead}>
            <Label>{sameHours ? "Opening and collection hours" : "Collection hours"}</Label>
            <Text size="small" weight="bold" color={collect.open ? "success" : "inkSoft"}>
              {sameHours ? open.text : collect.text}
            </Text>
          </View>
          <Week hours={store.collectHours} today={today} />
        </View>

        {!sameHours ? (
          <View style={styles.block}>
            <View style={styles.hoursHead}>
              <Label>Store hours</Label>
              <Text size="small" weight="bold" color={open.open ? "success" : "inkSoft"}>
                {open.text}
              </Text>
            </View>
            <Week hours={store.hours} today={today} />
          </View>
        ) : null}
      </ScrollView>

      <View style={[styles.drawerFoot, { paddingBottom: insets.bottom + space[3], borderTopColor: c.line, backgroundColor: c.paper }]}>
        <Button label="Collect here" onPress={onCollect} />
      </View>
    </Animated.View>
  );
}

/** The way there: driving time and distance by road, or why there isn't one. */
function WayThere({
  store,
  me,
  location,
  route,
  onAsk,
}: {
  store: Listed;
  me: Point | null;
  location: LocationState;
  route: ReturnType<typeof useStoreRoute>;
  onAsk: () => void;
}) {
  const c = useColors();
  if (!me) {
    if (location.status === "checking") {
      return (
        <View style={styles.way}>
          <ActivityIndicator size="small" color={c.pink} />
          <Text size="body" color="muted">
            Finding where you are…
          </Text>
        </View>
      );
    }
    return (
      <Press accessibilityLabel="Use my location to see the way there" onPress={onAsk} style={[styles.locate, { borderColor: c.line }]}>
        <MapPinIcon color={c.pink} size={icon.md} />
        <Text size="label" weight="bold" style={styles.flex}>
          See the way there from where you are
        </Text>
        <ChevronRightIcon color={c.muted} size={icon.sm} />
      </Press>
    );
  }
  const straight = formatKm(distanceKm(me, store));
  if (!canRouteFrom(me)) {
    return (
      <Text size="body" color="muted">
        {`${straight} away. Directions by road work inside South Africa.`}
      </Text>
    );
  }
  if (route.isPending) {
    return (
      <View style={styles.way} accessibilityLiveRegion="polite">
        <ActivityIndicator size="small" color={c.pink} />
        <Text size="body" color="muted">
          {`${straight} away · finding the way by road…`}
        </Text>
      </View>
    );
  }
  if (route.isError || !route.data) {
    return (
      <View style={styles.wayDone}>
        <Text size="hero" weight="extrabold" display numeric>
          {straight}
        </Text>
        <Text size="small" color="muted">
          {`away as the crow flies. ${route.error instanceof Error ? route.error.message : ""}`.trim()}
        </Text>
      </View>
    );
  }
  return (
    <Animated.View entering={FadeIn.duration(motion.duration.base)} style={styles.wayDone} accessible accessibilityLabel={`${formatMinutes(route.data.minutes)} by car, ${formatKm(route.data.km)} by road`}>
      <View style={styles.wayLine}>
        <Text size="hero" weight="extrabold" display numeric>
          {formatMinutes(route.data.minutes)}
        </Text>
        <Text size="bodyLg" weight="semibold" color="inkSoft" numeric>
          {`· ${formatKm(route.data.km)} by road`}
        </Text>
      </View>
      <Text size="small" color="muted">
        Driving time with traffic right now
      </Text>
    </Animated.View>
  );
}

function Fact({ title, body }: { title: string; body: string }) {
  return (
    <View style={styles.fact}>
      <Text size="label" weight="bold">
        {title}
      </Text>
      <Text size="body" color="muted">
        {body}
      </Text>
    </View>
  );
}

function Week({ hours, today }: { hours: DayHours[]; today: number }) {
  const c = useColors();
  return (
    <View>
      {weekHours(hours).map((d) => {
        const isToday = d.weekday === today;
        return (
          <View
            key={d.weekday}
            style={[styles.day, { borderBottomColor: c.line }]}
            accessible
            accessibilityLabel={`${d.day}${isToday ? ", today" : ""}: ${d.text === "Closed" ? "closed" : d.text.replace("–", " to ")}`}
          >
            <Text size="body" weight={isToday ? "bold" : "regular"} color={isToday ? "ink" : "inkSoft"}>
              {isToday ? `${d.day} · today` : d.day}
            </Text>
            <Text size="body" weight={isToday ? "bold" : "regular"} color={d.text === "Closed" ? "muted" : isToday ? "ink" : "inkSoft"} numeric>
              {d.text}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  back: { position: "absolute", left: SIDE },
  listArea: { flex: 1, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingTop: space[3] },
  head: { paddingHorizontal: SIDE, gap: space[3], paddingBottom: space[3] },
  locating: { flexDirection: "row", alignItems: "center", gap: space[2], paddingVertical: space[2] },
  locate: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    paddingVertical: space[3],
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  flex: { flex: 1, gap: space.half },
  rule: { height: StyleSheet.hairlineWidth, marginHorizontal: SIDE },
  row: { flexDirection: "row", alignItems: "center", gap: space[4], paddingHorizontal: SIDE, paddingVertical: space[4] },
  rowTags: { flexDirection: "row", alignItems: "center", gap: space[3] },
  chosen: { flexDirection: "row", alignItems: "center", gap: space[1] },
  rowEnd: { flexDirection: "row", alignItems: "center", gap: space[2] },
  empty: { paddingHorizontal: SIDE, paddingVertical: space[10], gap: space[3], alignItems: "center" },
  drawer: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: space[3],
  },
  drawerHead: { flexDirection: "row", alignItems: "flex-start", gap: space[4], paddingHorizontal: SIDE, paddingBottom: space[4] },
  drawerBody: { paddingHorizontal: SIDE, paddingBottom: space[6], gap: space[6] },
  drawerFoot: { paddingHorizontal: SIDE, paddingTop: space[3], borderTopWidth: StyleSheet.hairlineWidth },
  way: { flexDirection: "row", alignItems: "center", gap: space[2] },
  wayDone: { gap: space.half },
  wayLine: { flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", columnGap: space[2] },
  actions: { flexDirection: "row", gap: space[3] },
  action: {
    flex: 1,
    minHeight: control.pill + space[2],
    borderWidth: 1,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: space[3],
  },
  block: { gap: space[3] },
  hoursHead: { gap: space[2] },
  fact: { gap: space.half },
  day: { flexDirection: "row", justifyContent: "space-between", paddingVertical: space[2], borderBottomWidth: StyleSheet.hairlineWidth },
});
