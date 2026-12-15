import { router } from "expo-router";
import { useState } from "react";
import { FlatList, RefreshControl, StyleSheet, TextInput, View } from "react-native";
import Animated, { FadeInLeft } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, ErrorState, Label, LoadingState, ScreenHeader } from "@/components/chrome";
import { ChoiceSheet } from "@/components/choice-sheet";
import { FormScroll } from "@/components/form-scroll";
import { ChevronRightIcon, ScanIcon, ShieldLockIcon, StoreIcon, TruckIcon } from "@/components/icons";
import { Press } from "@/components/press";
import { Text } from "@/components/text";
import { HandheldSetup } from "@/components/handheld-setup";
import { StaffAvatar } from "@/components/staff-avatar";
import { useAccount } from "@/lib/account";
import { useHandheld, useHandheldState } from "@/lib/handheld";
import { unfinished, useClaim, useIsStaff, usePickQueue, useVerified, useVerifyStaff, type QueueOrder } from "@/lib/picking";
import { useNow } from "@/lib/use-now";
import { isPickerApp } from "@/lib/variant";
import { control, font, icon, motion, radius, space, type as typeScale, useColors } from "@/theme";

/**
 * Staff only: the orders waiting to be packed. A staff member signs in like anyone else, then proves
 * it's them with their authenticator app, the same as the admin. The database checks both on every
 * scan and count; this screen only decides what to show.
 */
export default function PickScreen() {
  const { session } = useHandheldState();
  // On a shared handheld nothing on this screen outlives the person it was for.
  return <PickQueue key={session} />;
}

function PickQueue() {
  const { phase } = useHandheldState();
  const { account, ready } = useAccount();
  const staff = useIsStaff(Boolean(account));
  const verified = useVerified(staff.data === true);

  // Alert Picker's lock covers the screen; there's nothing to load behind it.
  if (phase === "locked" || phase === "loading") return null;
  if (!ready || (account && staff.isPending))
    return (
      <Shell>
        <LoadingState label="Checking your access" />
      </Shell>
    );
  if (!account && isPickerApp) return <Welcome />;
  if (!account) {
    return (
      <Shell>
        <Message
          title="Sign in to pick orders"
          body="Use the email address the store has on its staff list."
          action={{ label: "Sign in", onPress: () => router.push("/sign-in?next=/pick") }}
        />
      </Shell>
    );
  }
  if (staff.data !== true) {
    return (
      <Shell>
        <Message
          title="Staff only"
          body="Picking is for the store's staff. If you work here, ask the owner to add this email address in the admin."
        />
      </Shell>
    );
  }
  if (verified.isPending)
    return (
      <Shell>
        <LoadingState label="Checking your access" />
      </Shell>
    );
  if (verified.isError)
    return (
      <Shell>
        <ErrorState error={verified.error} onRetry={() => void verified.refetch()} />
      </Shell>
    );
  if (!verified.data.verified)
    return (
      <Shell>
        <Verify hasAuthenticator={verified.data.hasAuthenticator} />
      </Shell>
    );
  if (phase === "setup")
    return (
      <Shell title="Nearly there">
        <HandheldSetup />
      </Shell>
    );
  return <Queue me={account.id} />;
}

/** In Alert Picker the handheld is shared, so the corner hands it to the next person. */
function Header({ title = "Pick orders" }: { title?: string }) {
  const { phase, person } = useHandheldState();
  const { lock, cancelSetup } = useHandheld();
  const [leaving, setLeaving] = useState(false);
  if (!isPickerApp) return <ScreenHeader title={title} back />;
  const setup = phase === "setup";
  return (
    <>
      <ScreenHeader
        title={title}
        right={
          <Press
            accessibilityLabel={setup ? "Cancel setting up" : "Lock this handheld"}
            onPress={() => (setup ? void cancelSetup() : setLeaving(true))}
            style={styles.leave}
          >
            <Text size="small" weight="bold" numberOfLines={1}>
              {setup ? "Cancel" : "Lock"}
            </Text>
          </Press>
        }
      />
      <ChoiceSheet
        open={leaving}
        onClose={() => setLeaving(false)}
        top={person ? <StaffAvatar avatar={person.avatar} size={space[16] + space[4]} /> : null}
        title={person ? `Done for now, ${firstName(person.name)}?` : "Done for now?"}
        body="Your PIN opens it again. If you're on an order, it stays yours."
        yes={{ label: "Lock my profile", onPress: () => void lock() }}
        no="Keep picking"
      />
    </>
  );
}

const firstName = (name: string) => name.split(" ")[0] ?? name;

/** Setting up, but not signed in yet (they came back from the sign-in page). */
function Welcome() {
  return (
    <Shell title="Add me">
      <View style={styles.message}>
        <Text size="hero" weight="extrabold" display accessibilityRole="header">
          First,{" "}
          <Text accent size="hero" color="pink">
            sign in.
          </Text>
        </Text>
        <Text size="bodyLg" color="inkSoft">
          Use the email address on the staff list, then your authenticator code. After today it&rsquo;s just your PIN.
        </Text>
        <WideButton label="Staff sign in" onPress={() => router.push("/sign-in?next=/pick")} />
      </View>
    </Shell>
  );
}

/** Full width, so either thumb reaches it with the handheld in one hand. */
function WideButton({ label, onPress }: { label: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Press accessibilityLabel={label} onPress={onPress} haptic scaleTo={0.98} style={[styles.wide, { backgroundColor: c.brand }]}>
      <Text size="label" weight="bold" color="onBrand">
        {label}
      </Text>
    </Press>
  );
}

function Shell({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <View style={styles.screen}>
      <Header title={title} />
      {children}
    </View>
  );
}

function Message({ title, body, action }: { title: string; body: string; action?: { label: string; onPress: () => void } }) {
  return (
    <View style={styles.message}>
      <Text size="heading" weight="extrabold" display>
        {title}
      </Text>
      <Text size="bodyLg" color="inkSoft">
        {body}
      </Text>
      {action ? <Button label={action.label} onPress={action.onPress} /> : null}
    </View>
  );
}

/** The 6-digit code from the staff member's authenticator app. Submits by itself at six digits. */
function Verify({ hasAuthenticator }: { hasAuthenticator: boolean }) {
  const c = useColors();
  const verify = useVerifyStaff();
  const [code, setCode] = useState("");
  if (!hasAuthenticator) {
    return (
      <Message
        title="Set up your authenticator first"
        body="Sign in to the staff admin on a computer once and add an authenticator app. Then come back here."
      />
    );
  }
  const submit = (value: string) => {
    if (value.length === 6 && !verify.isPending) verify.mutate(value, { onError: () => setCode("") });
  };
  return (
    <FormScroll style={styles.message} paddingBottom={space[6]}>
      <ShieldLockIcon color={c.pink} size={icon.xl} />
      <Text size="heading" weight="extrabold" display>
        Prove it&rsquo;s you
      </Text>
      <Text size="bodyLg" color="inkSoft">
        Open your authenticator app and type the 6-digit code for Alert Stationers, the same one you use for the admin.
      </Text>
      <TextInput
        value={code}
        onChangeText={(t) => {
          const digits = t.replace(/\D/g, "").slice(0, 6);
          setCode(digits);
          submit(digits);
        }}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="one-time-code"
        autoFocus
        maxLength={6}
        accessibilityLabel="6-digit code"
        placeholder="000000"
        placeholderTextColor={c.line}
        editable={!verify.isPending}
        style={[styles.code, { color: c.ink, borderBottomColor: verify.isError ? c.error : c.ink }]}
      />
      <Text size="small" weight="semibold" color={verify.isError ? "error" : "muted"} accessibilityLiveRegion="polite">
        {verify.isPending ? "Checking…" : verify.isError ? verify.error.message : "It changes every 30 seconds."}
      </Text>
    </FormScroll>
  );
}

type Way = "all" | "collect" | "courier";

function Queue({ me }: { me: string }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const queue = usePickQueue(true);
  const now = useNow();
  const { person } = useHandheldState();
  const [way, setWay] = useState<Way>("all");
  const claim = useClaim();
  const [asking, setAsking] = useState<QueueOrder | null>(null);
  const [refused, setRefused] = useState<string | null>(null);

  if (queue.isPending)
    return (
      <Shell>
        <LoadingState label="Loading orders to pack" />
      </Shell>
    );
  if (queue.isError)
    return (
      <Shell>
        <ErrorState error={queue.error} onRetry={() => void queue.refetch()} />
      </Shell>
    );
  const all = queue.data;
  const collect = all.filter((o) => o.collect).length;
  const mine = all.filter((o) => o.claim?.staffId === me);
  const shown = way === "all" ? all : all.filter((o) => o.collect === (way === "collect"));
  // What this person is on comes first, whichever way it goes out.
  const orders = [...mine, ...shown.filter((o) => o.claim?.staffId !== me)];
  const current = unfinished(all, me);
  const open = (o: QueueOrder) => router.push({ pathname: "/pick/[number]", params: { number: o.number } });
  // A free order asks first. Their own, somebody else's, or any other while they're busy, just opens.
  const choose = (o: QueueOrder) => {
    if (o.claim || current) return open(o);
    setRefused(null);
    setAsking(o);
  };
  const take = (o: QueueOrder) =>
    claim.mutate(o.id, {
      onSuccess: () => {
        setAsking(null);
        open(o);
      },
      onError: (e) => setRefused(e.message),
    });
  const units = orders.reduce((n, o) => n + o.units - o.picked, 0);
  // Next up: the oldest free order that can still be worked on (not stuck waiting on a customer).
  const next = current ? null : (orders.find((o) => !o.claim && o.waiting === 0 && o.picked < o.units) ?? null);

  return (
    <View style={styles.screen}>
      <Header />
      <FlatList
        data={orders}
        keyExtractor={(o) => o.id}
        contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + space[10] }]}
        refreshControl={<RefreshControl refreshing={queue.isRefetching} onRefresh={() => void queue.refetch()} tintColor={c.pink} />}
        ListHeaderComponent={
          <View style={styles.listHead}>
            <View style={styles.intro}>
              {person ? (
                <View style={styles.hello}>
                  <Animated.View entering={FadeInLeft.duration(motion.duration.slow)}>
                    <StaffAvatar avatar={person.avatar} size={space[16] + space[4]} />
                  </Animated.View>
                  <View style={styles.flex}>
                    <Text size="hero" weight="extrabold" display numberOfLines={1} accessibilityRole="header">
                      Hello{" "}
                      <Text accent size="hero" color="pink">
                        {firstName(person.name)}
                      </Text>
                    </Text>
                    <Text size="lead" weight="semibold" accessibilityLiveRegion="polite">
                      {all.length === 0
                        ? "Nothing waiting. All packed!"
                        : `You have ${all.length} live ${all.length === 1 ? "order" : "orders"}`}
                    </Text>
                  </View>
                </View>
              ) : (
                <Label>Waiting to pack</Label>
              )}
              {person ? null : all.length === 0 ? (
                <Text size="hero" weight="extrabold" display>
                  All packed
                </Text>
              ) : (
                <View style={styles.total} accessible accessibilityLabel={`${all.length} ${all.length === 1 ? "order" : "orders"}`}>
                  <Text size="display" weight="extrabold" display numeric>
                    {String(all.length)}
                  </Text>
                  <Text size="heading" weight="extrabold" display>
                    {all.length === 1 ? "order" : "orders"}
                  </Text>
                </View>
              )}
              <Text size="bodyLg" color="inkSoft">
                {all.length === 0
                  ? "New paid orders appear here by themselves."
                  : `${units} ${units === 1 ? "unit" : "units"} to pick${way === "all" ? "" : ` for ${way}`} · oldest first`}
              </Text>
            </View>
            {/* A customer at the counter comes before the shelves. */}
            <Press
              accessibilityLabel="Customer here to collect? Scan their code"
              haptic
              scaleTo={0.98}
              onPress={() => router.push("/hand-over")}
              style={[styles.collect, { borderColor: c.line }]}
            >
              <ScanIcon color={c.pink} size={icon.xl} strokeWidth={2.25} />
              <View style={styles.flex}>
                <Text size="label" weight="bold">
                  Customer here to collect?
                </Text>
                <Text size="small" color="muted">
                  Scan the QR on their order page
                </Text>
              </View>
              <ChevronRightIcon color={c.muted} size={icon.md} />
            </Press>
            {all.length > 0 ? (
              <View style={styles.ways} accessibilityRole="tablist">
                <WayTab
                  label="Collect"
                  detail="in store"
                  count={collect}
                  on={way === "collect"}
                  dim={way === "courier"}
                  tint={c.tintSky}
                  onPress={() => setWay(way === "collect" ? "all" : "collect")}
                >
                  <StoreIcon color={c.ink} size={icon.xl} />
                </WayTab>
                <WayTab
                  label="Courier"
                  detail="to deliver"
                  count={all.length - collect}
                  on={way === "courier"}
                  dim={way === "collect"}
                  tint={c.tintLilac}
                  onPress={() => setWay(way === "courier" ? "all" : "courier")}
                >
                  <TruckIcon color={c.ink} size={icon.xl} />
                </WayTab>
              </View>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          all.length > 0 ? (
            <Text size="body" color="muted" style={styles.empty}>
              {`No ${way} orders waiting.`}
            </Text>
          ) : undefined
        }
        ItemSeparatorComponent={() => <View style={[styles.rule, { backgroundColor: c.line }]} />}
        renderItem={({ item }) => (
          <QueueRow order={item} now={now} mine={item.claim?.staffId === me} next={item.id === next?.id} onPress={() => choose(item)} />
        )}
      />
      <ChoiceSheet
        open={asking !== null}
        onClose={() => setAsking(null)}
        title={`Pick ${asking?.number ?? ""}?`}
        body={asking ? `${asking.collect ? "Collect in store" : "Courier"}, ${leftToPick(asking)}. It's yours until it's packed.` : ""}
        error={refused}
        busy={claim.isPending}
        yes={{ label: "Yes, I'll pick it", onPress: () => asking && take(asking), stay: true }}
        other={{ label: "Just look", onPress: () => asking && open(asking) }}
        no="Not now"
      />
    </View>
  );
}

/**
 * One half of the Collect / Courier split: a count to read at a glance, and a filter to tap. Each
 * has its own soft wash (collect blue, courier lilac), flat and frameless; the one showing is underlined, the other fades back.
 */
function WayTab({
  label,
  detail,
  count,
  on,
  dim,
  tint,
  onPress,
  children,
}: {
  label: string;
  detail: string;
  count: number;
  on: boolean;
  dim: boolean;
  tint: string;
  onPress: () => void;
  children: React.ReactNode;
}) {
  const c = useColors();
  return (
    <Press
      accessibilityRole="tab"
      accessibilityState={{ selected: on }}
      accessibilityLabel={`${label}: ${count} ${count === 1 ? "order" : "orders"}${on ? ", showing only these" : ""}`}
      accessibilityHint={on ? "Shows every order again" : `Shows only ${label.toLowerCase()} orders`}
      onPress={onPress}
      scaleTo={0.98}
      style={[styles.way, { backgroundColor: tint }, dim && styles.wayDim]}
    >
      {children}
      <View style={styles.wayText}>
        <Text size="hero" weight="extrabold" numeric>
          {String(count)}
        </Text>
        <Text size="small" weight="bold">
          {label}
        </Text>
        <Text size="small" color="inkSoft">
          {detail}
        </Text>
      </View>
      {/* The filter showing is underlined in ink, like a tab. */}
      <View style={[styles.wayMark, { backgroundColor: on ? c.ink : "transparent" }]} />
    </Press>
  );
}

function ago(iso: string, now: number): string {
  const minutes = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return `${days} ${days === 1 ? "day" : "days"} ago`;
}

const leftToPick = (o: QueueOrder) => `${o.units - o.picked} ${o.units - o.picked === 1 ? "unit" : "units"} to pick`;

function QueueRow({
  order,
  now,
  mine,
  next,
  onPress,
}: {
  order: QueueOrder;
  now: number;
  mine: boolean;
  next: boolean;
  onPress: () => void;
}) {
  const c = useColors();
  const share = order.units ? order.picked / order.units : 1;
  const started = order.picked > 0;
  const other = order.claim && !mine ? firstName(order.claim.name) : null;
  const big = next || mine;
  const ready = share >= 1 && order.waiting === 0;
  const state = other
    ? { text: `${other} is picking this`, color: "pink" as const }
    : order.waiting
      ? { text: `Waiting on ${order.waiting} missing ${order.waiting === 1 ? "item" : "items"}`, color: "error" as const }
      : ready
        ? { text: "Picked: ready to pack", color: "success" as const }
        : started
          ? { text: mine ? "Picking" : "Started, nobody on it now", color: "ink" as const }
          : { text: "Not started", color: "muted" as const };
  const Way = order.collect ? StoreIcon : TruckIcon;
  return (
    <Press
      accessibilityLabel={`${mine ? "Yours: " : next ? "Next up: " : ""}${order.number}, ${order.collect ? "collect in store" : "courier"}, ${order.picked} of ${order.units} picked. ${state.text}`}
      onPress={onPress}
      scaleTo={0.985}
      style={[styles.row, big && styles.rowNext, other !== null && styles.rowOther]}
    >
      {mine ? <Label>You&rsquo;re on this one</Label> : next ? <Label>Next up</Label> : null}
      <View style={styles.rowMain}>
        <View style={styles.wayIcon}>
          <Way color={order.collect ? c.pink : c.ink} size={big ? icon.xl + space[2] : icon.xl} />
        </View>
        <View style={styles.flex}>
          <Text size={big ? "hero" : "title"} weight="extrabold" numeric>
            {order.number}
          </Text>
          <Text size="small" color="muted" numberOfLines={1}>
            <Text size="small" weight="bold" color={order.collect ? "pink" : "ink"}>
              {order.collect ? "Collect" : "Courier"}
            </Text>
            {` · paid ${ago(order.placedAt, now)}`}
          </Text>
        </View>
        <View style={styles.tally}>
          <Text size={big ? "hero" : "title"} weight="extrabold" numeric color={ready ? "success" : "ink"}>
            {`${order.picked}/${order.units}`}
          </Text>
          <Text size="caption" color="muted">
            {order.units === 1 ? "unit" : "units"}
          </Text>
        </View>
        <ChevronRightIcon color={c.muted} size={icon.md} />
      </View>
      <View style={styles.rowFoot}>
        <View style={[styles.track, { backgroundColor: c.line }]}>
          <View style={[styles.fill, { width: `${share * 100}%`, backgroundColor: ready ? c.success : order.waiting ? c.error : c.ink }]} />
        </View>
        <Text size="caption" weight="bold" color={state.color}>
          {state.text}
        </Text>
      </View>
    </Press>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1, gap: space[1] },
  hello: { flexDirection: "row", alignItems: "center", gap: space[4], marginBottom: space[2] },
  leave: { width: control.round * 2, minHeight: control.round, justifyContent: "center", alignItems: "flex-end" },
  wide: { height: control.button, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  message: { padding: space[6], gap: space[4] },
  code: {
    fontFamily: font.extrabold,
    fontSize: typeScale.display.size,
    letterSpacing: space[3],
    borderBottomWidth: 2,
    paddingVertical: space[2],
    minHeight: control.button,
  },
  list: { paddingHorizontal: space[5] },
  listHead: { gap: space[6], paddingTop: space[2], paddingBottom: space[4] },
  intro: { gap: space[1] },
  collect: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[4],
    paddingVertical: space[4],
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  total: { flexDirection: "row", alignItems: "baseline", gap: space[2] },
  // The Collect / Courier split: two soft colour washes, edge to edge across the screen. Flat: no
  // frame, no rounded corners, no shadow.
  ways: { flexDirection: "row", marginHorizontal: -space[5] },
  way: { flex: 1, flexDirection: "row", alignItems: "center", gap: space[3], paddingVertical: space[5], paddingHorizontal: space[5] },
  wayDim: { opacity: 0.5 },
  wayText: { flex: 1, gap: space.half },
  wayMark: { position: "absolute", left: 0, right: 0, bottom: 0, height: 3 },
  empty: { paddingVertical: space[8], textAlign: "center" },
  rule: { height: StyleSheet.hairlineWidth },
  row: { gap: space[3], paddingVertical: space[5] },
  // Someone else's: there to see, quieter than what this person can take.
  rowOther: { opacity: 0.7 },
  rowNext: { paddingTop: space[2], paddingBottom: space[6] },
  rowMain: { flexDirection: "row", alignItems: "center", gap: space[3] },
  wayIcon: { width: icon.xl + space[2], alignItems: "center" },
  tally: { alignItems: "flex-end" },
  rowFoot: { gap: space[2], paddingLeft: icon.xl + space[2] + space[3], paddingRight: icon.md + space[3] },
  track: { height: space[1], borderRadius: radius.pill, overflow: "hidden" },
  fill: { height: "100%", borderRadius: radius.pill },
});
