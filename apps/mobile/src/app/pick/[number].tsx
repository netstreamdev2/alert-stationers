import type { BarcodeScanningResult } from "expo-camera";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet, TextInput, View } from "react-native";
import Animated, {
  cancelAnimation,
  interpolateColor,
  LinearTransition,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { draftFromBox, gramsToKg, packingBoxOf, recordedGrams, suggestedBoxes, type RecordedBox } from "@alert/core/courier";
import { ChoiceSheet } from "@/components/choice-sheet";
import { ErrorState, Label, LoadingState, ScreenHeader } from "@/components/chrome";
import { CheckIcon, ScanIcon } from "@/components/icons";
import { ItemDrawer } from "@/components/item-drawer";
import { useKeyboardHeight } from "@/lib/keyboard";
import { Press } from "@/components/press";
import { describe, ScanPop, type Outcome, type Source } from "@/components/scan-pop";
import { Text } from "@/components/text";
import { WeighSheet } from "@/components/weigh-sheet";
import { pickKey } from "@alert/core/orders";
import { useAccount } from "@/lib/account";
import { stillHere } from "@/lib/handheld";
import { hasHardwareScanner, triggerScan, useHardwareScans } from "@/lib/hardware-scanner";
import {
  lookupCode,
  unfinished,
  useClaim,
  usePickOrder,
  usePickQueue,
  type PickerError,
  type PickRow,
  type ShortfallReason,
} from "@/lib/picking";
import { useScanSounds } from "@/lib/scan-sounds";
import { alpha, control, font, icon, motion, radius, space, type as typeScale, useColors } from "@/theme";

/** How long a line a scan just finished stays at the top, green, before it sinks to the bottom. */
const DONE_HOLD_MS = 2000;
/**
 * The camera reports a barcode many times a second while it's in view. One item counts once:
 * the same code counts again only after it has been out of sight this long (take it away, then
 * show the next one)...
 */
const SAME_CODE_GAP_MS = 1200;
/** ...and after any scan the camera rests this long, so a second item in the frame isn't caught too. */
const SCAN_REST_MS = 1000;

/** How long the scanner shows its green tick before it puts itself away. */
const SUCCESS_HOLD_MS = 750;

/** Trigger scans that arrive while the last one is still being counted wait their turn, up to this many. */
const MAX_WAITING = 20;

type Said = { ok: boolean; text: string } | null;

/**
 * Picking one order: press Pick item and show the camera one item (or type its code) as it goes in the box. The
 * database counts it, refuses anything not in the order or one too many, and the admin's list
 * crosses it off live. Mark packed unlocks only when every line is counted.
 */
export default function PickOrderScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { number } = useLocalSearchParams<{ number: string }>();
  const { query, scan, reportMissing, saveBoxes, markPacked } = usePickOrder(number, true);
  // Only the person who took the order picks it; anyone else can look.
  const { account } = useAccount();
  const me = account?.id ?? null;
  const queue = usePickQueue(true);
  const claim = useClaim();
  const [asking, setAsking] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const holder = query.data?.claim ?? null;
  const mine = holder !== null && holder.staffId === me;
  const finishFirst = me && queue.data ? unfinished(queue.data, me) : null;
  const [said, setSaid] = useState<Said>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  // The scanner comes up for one item at a time, and puts itself away once that item counts.
  const [scanning, setScanning] = useState(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const attempt = useRef(0);
  const [typed, setTyped] = useState("");
  const [torch, setTorch] = useState(false);
  const [sound, setSound] = useState(true);
  const play = useScanSounds(sound);
  const [viewing, setViewing] = useState<string | null>(null);
  // Weighing a courier order's boxes, once everything is in them.
  const [weighing, setWeighing] = useState(false);
  const busy = useRef(false);
  const waitingScans = useRef<string[]>([]);
  const list = useRef<React.ComponentRef<typeof ScrollView>>(null);
  // Typing a code: the keyboard covers the bottom of the screen, so the field scrolls up to just
  // under the header and the Mark packed bar steps aside until the keyboard closes.
  const keyboard = useKeyboardHeight();
  const typeY = useRef(0);
  const typing = useRef(false);
  const [barHeight, setBarHeight] = useState(0);
  // The order lines were last scanned in (newest first at the top), and lines that a scan just
  // finished, which stay at the top in green for a moment before sinking to the bottom.
  const scanSeq = useRef(0);
  const [recent, setRecent] = useState<Record<string, number>>({});
  const [holding, setHolding] = useState<Record<string, true>>({});
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => {
    const pending = timers.current;
    return () => {
      pending.forEach(clearTimeout);
      if (closeTimer.current) clearTimeout(closeTimer.current);
    };
  }, []);
  // The last code the camera counted (or refused), and when it last saw it; and when it may take the next one.
  const last = useRef<{ code: string; seenAt: number }>({ code: "", seenAt: 0 });
  const restUntil = useRef(0);
  const reduceMotion = useReducedMotion();
  useEffect(() => {
    if (keyboard > 0 && typing.current) list.current?.scrollTo({ y: Math.max(0, typeY.current - space[3]), animated: !reduceMotion });
  }, [keyboard, reduceMotion]);
  const shake = useSharedValue(0);
  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shake.get() }] }));

  const nudge = (ok: boolean) => {
    if (!ok && !reduceMotion) {
      shake.set(
        withSequence(
          withTiming(-8, { duration: 50 }),
          withTiming(8, { duration: 50 }),
          withTiming(-5, { duration: 50 }),
          withTiming(0, { duration: 60 }),
        ),
      );
    }
    void Haptics.notificationAsync(ok ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error);
  };
  /** A message about the order as a whole (a report, packing): it takes over from the last scan. */
  const tell = (next: Said) => {
    setSaid(next);
    setOutcome(null);
    if (next) nudge(next.ok);
  };
  const openScanner = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    if (outcome?.source === "camera") setOutcome(null);
    setScanning(true);
  };
  const closeScanner = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    setScanning(false);
    // A refusal belongs to the scanner; once it's away, only a good count stays on the list.
    setOutcome((prev) => (prev && prev.source === "camera" && !prev.ok ? null : prev));
  };

  const count = (code: string, source: Source) => {
    const value = code.trim();
    if (!value || busy.current) return;
    busy.current = true;
    attempt.current += 1;
    const at = attempt.current;
    scan.mutate(value, {
      onSuccess: (r) => {
        if (source === "typed") setTyped("");
        const key = pickKey(r.position, r.alternative);
        scanSeq.current += 1;
        const seq = scanSeq.current;
        setRecent((prev) => ({ ...prev, [key]: seq }));
        if (r.qty >= r.need) {
          setHolding((prev) => ({ ...prev, [key]: true }));
          timers.current.push(
            setTimeout(
              () =>
                setHolding((prev) => {
                  const next = { ...prev };
                  delete next[key];
                  return next;
                }),
              DONE_HOLD_MS,
            ),
          );
        }
        // The scanned line is now first in the list: bring it into view.
        list.current?.scrollTo({ y: 0, animated: !reduceMotion });
        // For a trigger scan the handheld has already beeped by itself.
        if (r.qty >= r.need) play("done");
        else if (source !== "laser") play("scan");
        setSaid(null);
        setOutcome({ ok: true, source, name: r.name, qty: r.qty, need: r.need, at });
        nudge(true);
        if (source === "camera") {
          if (closeTimer.current) clearTimeout(closeTimer.current);
          closeTimer.current = setTimeout(() => setScanning(false), SUCCESS_HOLD_MS);
        }
      },
      onError: (e: PickerError) => {
        play("error");
        // The answer shows at the top of the list; a trigger scan can happen with it scrolled away.
        if (source === "laser") list.current?.scrollTo({ y: 0, animated: !reduceMotion });
        const kind = e.code === "PT404" ? "wrong" : e.code === "PT409" ? "extra" : "failed";
        setSaid(null);
        setOutcome({ ok: false, source, kind, code: value, message: e.message, scanned: kind === "wrong" ? undefined : null, at });
        nudge(false);
        // Name what was scanned, so the picker sees which item they're holding, not just "wrong".
        if (kind === "wrong") {
          void lookupCode(value).then((scanned) =>
            setOutcome((prev) => (prev && !prev.ok && prev.at === at ? { ...prev, scanned } : prev)),
          );
        }
      },
      onSettled: () => {
        busy.current = false;
        const next = waitingScans.current.shift();
        if (next) count(next, "laser");
      },
    });
  };

  // On a handheld every squeeze of the trigger is one item: count each, in order, dropping none.
  // Not while a drawer or the camera covers the list, so a count never happens out of sight.
  const canScan = query.data?.status === "paid" && !viewing && !scanning && !asking && !weighing;
  const ask = () => {
    setRefused(null);
    setAsking(true);
  };
  useHardwareScans(canScan, (code) => {
    stillHere();
    // On an order they haven't taken, the trigger asks the same question as the button.
    if (!mine) {
      play("error");
      if (holder) tell({ ok: false, text: `${holder.name} is picking this one.` });
      else ask();
      return;
    }
    if (!busy.current) count(code, "laser");
    else if (waitingScans.current.length < MAX_WAITING) waitingScans.current.push(code);
  });

  const onBarcode = (result: BarcodeScanningResult) => {
    const now = Date.now();
    const code = result.data;
    if (code === last.current.code) {
      // Still the same item in front of the camera: keep noting it, never count it twice.
      const gap = now - last.current.seenAt;
      last.current.seenAt = now;
      if (gap < SAME_CODE_GAP_MS) return;
    }
    if (now < restUntil.current || busy.current) return;
    last.current = { code, seenAt: now };
    restUntil.current = now + SCAN_REST_MS;
    count(code, "camera");
  };

  if (query.isPending)
    return (
      <Screen title={number}>
        <LoadingState label="Loading the pick list" />
      </Screen>
    );
  if (query.isError)
    return (
      <Screen title={number}>
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      </Screen>
    );
  const order = query.data;
  if (!order) {
    return (
      <Screen title={number}>
        <View style={styles.pad}>
          <Text size="heading" weight="extrabold" display>
            We can&rsquo;t find that order
          </Text>
        </View>
      </Screen>
    );
  }

  const packed = order.status !== "paid";
  // Being picked (newest scan first), then still to pick (shelf order), then reported, then done.
  // A line a scan just finished stays on top, green, for a moment first.
  // A line whose missing units still wait for the customer (or for stock) isn't done, however
  // much of it is in the box.
  const rank = (r: PickRow) => {
    const boxed = r.need > 0 && r.picked >= r.need;
    if (holding[r.key] && boxed && !r.waiting) return 0;
    if (!boxed && r.picked > 0) return 1;
    if (!boxed && r.need > 0) return 2;
    if (r.need === 0 || r.waiting || (r.canReport && r.missing > 0)) return 3;
    return 4;
  };
  const rows = order.rows
    .map((r, i) => ({ r, i, rank: rank(r) }))
    .sort((a, b) => a.rank - b.rank || (a.rank <= 1 ? (recent[b.r.key] ?? 0) - (recent[a.r.key] ?? 0) : 0) || a.i - b.i)
    .map((x) => x.r);
  const units = rows.reduce((n, r) => n + r.need, 0);
  const done = rows.reduce((n, r) => n + Math.min(r.picked, r.need), 0);
  const allPicked = done >= units;
  const waiting = rows.filter((r) => r.waiting).length;
  const unreported = rows.filter((r) => r.canReport && r.missing > 0).length;
  // What the scanner asks for: the first line still to pick, in list order (any line counts).
  const expected = rows.find((r) => r.need > 0 && r.picked < r.need) ?? null;
  const camera = outcome?.source === "camera" ? outcome : null;
  const laser = outcome?.source === "laser" ? outcome : null;
  const typedOutcome = outcome?.source === "typed" ? outcome : null;
  const blocker = packed
    ? null
    : !allPicked
      ? `${units - done} ${units - done === 1 ? "unit" : "units"} still to pick`
      : unreported > 0
        ? "Report the items that were short at payment first"
        : waiting > 0
          ? "Waiting on missing items: the customer is choosing"
          : null;
  // A courier order is weighed once everything is in the box: its size and weight go to the courier.
  const courier = !order.collect;
  const weighFirst = courier && order.boxes.length === 0 && !blocker;
  const openWeigh = () => {
    saveBoxes.reset();
    setWeighing(true);
  };
  const weighed = (boxes: RecordedBox[]) =>
    saveBoxes.mutate(boxes, {
      onSuccess: () => {
        setWeighing(false);
        tell({ ok: true, text: `Weighed: ${boxesText(boxes)}. Mark it packed once it's sealed.` });
      },
    });

  const take = () =>
    claim.mutate(order.id, {
      onSuccess: () => {
        setAsking(false);
        setSaid(null);
      },
      onError: (e) => setRefused(e.message),
    });

  return (
    <View style={styles.screen}>
      <ScreenHeader title={order.number} back />
      <ScrollView
        ref={list}
        importantForAccessibility={weighing ? "no-hide-descendants" : "auto"}
        accessibilityElementsHidden={weighing}
        // Room to scroll everything clear of whatever covers the bottom: the keyboard, or the bar.
        contentContainerStyle={[
          styles.body,
          { paddingBottom: (keyboard > 0 ? keyboard : Math.max(barHeight, insets.bottom + control.button)) + space[8] },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        {packed ? (
          <View style={styles.pad}>
            <Label>Done</Label>
            <Text size="hero" weight="extrabold" display>
              Packed
            </Text>
            <Text size="bodyLg" color="inkSoft">
              {`${order.number} is packed and off the list. Nice work.`}
            </Text>
          </View>
        ) : (
          <>
            <View style={styles.progressHead}>
              <Text size="hero" weight="extrabold" numeric color={allPicked ? "success" : "ink"}>
                {`${done}/${units}`}
              </Text>
              <Text size="body" color="muted">
                units picked
              </Text>
            </View>
            <View style={[styles.track, { backgroundColor: c.line }]}>
              <View
                style={[styles.fill, { width: `${units ? (done / units) * 100 : 100}%`, backgroundColor: allPicked ? c.success : c.ink }]}
              />
            </View>

            {/* The last thing that happened: a scan that counted, a report, packing. */}
            {said || camera?.ok ? (
              <Animated.View style={shakeStyle}>
                <Text
                  size="label"
                  weight="bold"
                  color={camera?.ok ? "success" : said?.ok ? "success" : "error"}
                  accessibilityLiveRegion="polite"
                  style={styles.said}
                >
                  {camera?.ok ? `Counted · ${camera.name} · ${camera.qty} of ${camera.need}` : said?.text}
                </Text>
              </Animated.View>
            ) : null}

            {laser ? <CodeAnswer outcome={laser} /> : null}

            {mine ? (
              <View
                style={[
                  styles.typeRow,
                  { borderColor: typedOutcome && !typedOutcome.ok ? c.error : c.lineStrong },
                  typedOutcome && !typedOutcome.ok && styles.typeRowWrong,
                ]}
                onLayout={(e) => {
                  typeY.current = e.nativeEvent.layout.y;
                }}
              >
                <TextInput
                  value={typed}
                  onChangeText={(v) => {
                    setTyped(v);
                    // Editing the code puts the last answer away; it was about the old code.
                    if (typedOutcome && !typedOutcome.ok) setOutcome(null);
                  }}
                  placeholder="Type a barcode or SKU"
                  placeholderTextColor={c.muted}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  returnKeyType="done"
                  // The keyboard stays up, so a wrong code can be fixed and sent again straight away.
                  submitBehavior="submit"
                  onSubmitEditing={() => count(typed, "typed")}
                  accessibilityLabel="Barcode or SKU"
                  onFocus={() => {
                    typing.current = true;
                  }}
                  onBlur={() => {
                    typing.current = false;
                  }}
                  style={[styles.typeInput, { color: c.ink }]}
                />
                <Press
                  accessibilityLabel="Count this code"
                  onPress={() => count(typed, "typed")}
                  disabled={!typed.trim()}
                  style={[styles.typeButton, { backgroundColor: typed.trim() ? c.ink : c.line }]}
                >
                  <Text size="label" weight="bold" color="paper">
                    Add
                  </Text>
                </Press>
              </View>
            ) : null}
            {typedOutcome ? <CodeAnswer outcome={typedOutcome} /> : null}

            <View>
              {rows.map((r, i) => (
                <LineRow
                  key={r.key}
                  row={r}
                  first={i === 0}
                  looking={!mine}
                  onReport={(missing, reason) =>
                    reportMissing.mutate(
                      { row: r, missing, reason },
                      {
                        onSuccess: ({ found }) =>
                          tell({
                            ok: true,
                            text: r.alternative
                              ? `Swap cancelled.${found > 0 ? ` Put the ${found} you found back on the shelf.` : ""} The customer chooses again.`
                              : `Reported ${reason === "out_of_stock" ? "out of stock" : "missing"}. The customer chooses what happens next.`,
                          }),
                        onError: (e) => tell({ ok: false, text: e.message }),
                      },
                    )
                  }
                  reporting={reportMissing.isPending}
                  onOpen={() => setViewing(r.key)}
                />
              ))}
            </View>
          </>
        )}
      </ScrollView>

      <View
        style={[
          styles.bar,
          { paddingBottom: insets.bottom + space[3], backgroundColor: c.paper, borderTopColor: c.line },
          keyboard > 0 && styles.hidden,
        ]}
        onLayout={(e) => setBarHeight(e.nativeEvent.layout.height)}
        accessibilityElementsHidden={keyboard > 0 || weighing}
        importantForAccessibility={keyboard > 0 || weighing ? "no-hide-descendants" : "auto"}
      >
        {packed ? (
          <Press
            accessibilityLabel="Back to the orders"
            onPress={() => router.back()}
            style={[styles.packButton, { backgroundColor: c.ink }]}
          >
            <Text size="label" weight="bold" color="paper">
              Next order
            </Text>
          </Press>
        ) : !mine ? (
          <>
            <Text size="small" weight="semibold" color={holder ? "pink" : "muted"} align="center">
              {holder ? `${holder.name} is picking this one. You can look.` : "Just looking. Nobody is picking this one yet."}
            </Text>
            {holder ? null : (
              <Press accessibilityLabel="Pick this order" haptic onPress={ask} style={[styles.packButton, { backgroundColor: c.brand }]}>
                <Text size="label" weight="bold" color="onBrand">
                  Pick this order
                </Text>
              </Press>
            )}
          </>
        ) : (
          <>
            {blocker ? (
              <Text size="small" weight="semibold" color="muted" align="center">
                {blocker}
              </Text>
            ) : null}
            {!allPicked ? (
              <Press
                accessibilityLabel={hasHardwareScanner ? "Scan item" : "Pick item"}
                accessibilityHint={hasHardwareScanner ? "Fires the scanner, like the trigger" : "Opens the camera for one item"}
                haptic
                onPress={hasHardwareScanner ? triggerScan : openScanner}
                style={[styles.packButton, styles.scanButton, { backgroundColor: c.brand }]}
              >
                <ScanIcon color={c.onBrand} size={icon.lg} strokeWidth={2.25} />
                <Text size="label" weight="bold" color="onBrand">
                  {hasHardwareScanner ? "Scan item" : "Pick item"}
                </Text>
              </Press>
            ) : weighFirst ? (
              <>
                <Text size="small" weight="semibold" color="muted" align="center">
                  Everything&rsquo;s in. Weigh the box for the courier.
                </Text>
                <Press
                  accessibilityLabel="Weigh the box"
                  accessibilityHint="Its size and weight go to the courier"
                  haptic
                  onPress={openWeigh}
                  style={[styles.packButton, { backgroundColor: c.brand }]}
                >
                  <Text size="label" weight="bold" color="onBrand">
                    Weigh the box
                  </Text>
                </Press>
              </>
            ) : (
              <>
                {courier && order.boxes.length > 0 ? (
                  <View style={styles.weighedRow}>
                    <Text size="small" weight="bold" numeric style={styles.flex} numberOfLines={2}>
                      {boxesText(order.boxes)}
                    </Text>
                    <Press accessibilityLabel="Change the boxes" onPress={openWeigh} style={styles.change}>
                      <Text size="small" weight="bold" color="pink">
                        Change
                      </Text>
                    </Press>
                  </View>
                ) : null}
                <Press
                  accessibilityLabel="Mark packed"
                  accessibilityState={{ disabled: Boolean(blocker) || markPacked.isPending }}
                  disabled={Boolean(blocker) || markPacked.isPending}
                  haptic
                  onPress={() =>
                    markPacked.mutate(undefined, {
                      onSuccess: () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
                      onError: (e) => tell({ ok: false, text: e.message }),
                    })
                  }
                  style={[styles.packButton, { backgroundColor: blocker ? c.line : c.brand }]}
                >
                  <Text size="label" weight="bold" color={blocker ? "muted" : "onBrand"}>
                    {markPacked.isPending ? "Saving…" : "Mark packed"}
                  </Text>
                </Press>
              </>
            )}
          </>
        )}
      </View>
      {finishFirst && !mine ? (
        <ChoiceSheet
          open={asking && !holder}
          onClose={() => setAsking(false)}
          title={`Finish ${finishFirst.number} first`}
          body={`You're still on it: ${finishFirst.picked} of ${finishFirst.units} units picked. Pack it, then take this one.`}
          yes={{
            label: `Go to ${finishFirst.number}`,
            onPress: () => router.replace({ pathname: "/pick/[number]", params: { number: finishFirst.number } }),
          }}
          no="Keep looking"
        />
      ) : (
        <ChoiceSheet
          open={asking && !holder}
          onClose={() => setAsking(false)}
          title={`Pick ${order.number}?`}
          body="It's yours until it's packed, and nobody else can pick it."
          error={refused}
          busy={claim.isPending}
          yes={{ label: "Yes, I'll pick it", onPress: take, stay: true }}
          no="Keep looking"
        />
      )}
      <ItemDrawer row={order.rows.find((r) => r.key === viewing) ?? null} onClose={() => setViewing(null)} />
      <WeighSheet
        open={weighing && !packed && mine}
        start={order.boxes.length > 0 ? order.boxes.map(draftFromBox) : suggestedBoxes(order.goods)}
        saving={saveBoxes.isPending}
        error={saveBoxes.error?.message ?? null}
        onSave={weighed}
        onClose={() => setWeighing(false)}
      />
      <ScanPop
        open={scanning && !packed && mine}
        onClose={closeScanner}
        onBarcode={onBarcode}
        outcome={camera}
        checking={scan.isPending}
        expected={expected}
        torch={torch}
        onTorch={() => setTorch((v) => !v)}
        sound={sound}
        onSound={() => setSound((v) => !v)}
      />
    </View>
  );
}

/** "Medium box · 2.35 kg", or "2 boxes · 7.4 kg": what was weighed, as the scale showed it. */
function boxesText(boxes: readonly RecordedBox[]): string {
  const [only] = boxes;
  if (boxes.length === 1 && only) return `${packingBoxOf(only)?.label ?? "Box of its own size"} · ${gramsToKg(only.weightGrams)}\u00a0kg`;
  return `${boxes.length} boxes · ${gramsToKg(recordedGrams(boxes))}\u00a0kg`;
}

function Screen({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.screen}>
      <ScreenHeader title={title} back />
      {children}
    </View>
  );
}

/**
 * The answer to a typed code, right under the field so the keyboard never hides it, or to a trigger
 * scan, above it: green when it counted, and a clear "try again" when it didn't. A typed code stays
 * in the field to be corrected.
 */
function CodeAnswer({ outcome }: { outcome: Outcome }) {
  const c = useColors();
  if (outcome.ok) {
    return (
      <View style={styles.typedAnswer} accessibilityLiveRegion="polite">
        <Text size="label" weight="bold" color="success">
          {`Counted · ${outcome.name} · ${outcome.qty} of ${outcome.need}`}
        </Text>
      </View>
    );
  }
  const what =
    outcome.kind === "wrong"
      ? outcome.scanned === undefined
        ? "Checking what that code is…"
        : outcome.scanned
          ? `That code is ${describe(outcome.scanned)}, which isn't in this order.`
          : outcome.source === "typed"
            ? "We don't recognise that code. Check each digit."
            : "The store doesn't sell anything with that barcode."
      : outcome.message;
  return (
    <View style={[styles.typedAnswer, styles.miss, { borderLeftColor: c.error }]} accessibilityLiveRegion="assertive">
      <Text size="label" weight="extrabold" color="error">
        {outcome.kind === "wrong" ? "Wrong item. Please try again." : outcome.kind === "extra" ? "One too many." : "That didn't count."}
      </Text>
      <Text size="small" color="inkSoft">
        {outcome.kind === "wrong" && outcome.source === "typed" ? `Re-enter the code carefully. ${what}` : what}
      </Text>
    </View>
  );
}

type LineTone = "none" | "partial" | "done" | "reported";

/**
 * One line, colour-coded: plain until the first unit is in; each scan flashes green; a part-picked
 * line pulses amber; a full line turns solid green; a line reported missing or out of stock is red.
 * Counting is only by scanning or typing a code, never by hand.
 */
function LineRow({
  row,
  first,
  looking,
  onReport,
  reporting,
  onOpen,
}: {
  row: PickRow;
  first: boolean;
  /** Somebody else's order, or not taken yet: there to see, not to change. */
  looking: boolean;
  onReport: (missing: number, reason: ShortfallReason) => void;
  reporting: boolean;
  onOpen: () => void;
}) {
  const c = useColors();
  const reduceMotion = useReducedMotion();
  const [finding, setFinding] = useState(false);
  const [reason, setReason] = useState<ShortfallReason | null>(null);
  // Everything this line can take is in the box. It's only done once nothing is still waiting on
  // the customer: until then it stays red and counts against what was ordered (1/2, not 1/1).
  const boxed = row.need > 0 && row.picked >= row.need;
  const nothing = row.need === 0;
  // Units short when it was paid still have to be reported, even with the rest in the box.
  const shortAtPayment = row.canReport && row.missing > 0;
  const complete = boxed && !row.waiting && !shortAtPayment;
  const tone: LineTone = complete
    ? "done"
    : row.picked > 0 && !boxed
      ? "partial"
      : nothing || row.reason || row.waiting || shortAtPayment
        ? "reported"
        : "none";
  const outOf = row.waiting ? row.need + row.missing : row.need;
  // Flat colour across the whole row: plain until the first unit is in, a pulsing amber while
  // part-picked, solid green when done, soft red once reported missing or out of stock.
  const base =
    tone === "done" ? c.success : tone === "partial" ? alpha(c.warning, 0.14) : tone === "reported" ? alpha(c.error, 0.12) : c.paper;
  const hue = alpha(c.warning, 0.42);
  const onSolid = tone === "done";

  // A green flash on every unit that goes in, then back to the line's colour.
  const flash = useSharedValue(0);
  const seen = useRef(row.picked);
  useEffect(() => {
    if (row.picked > seen.current && !reduceMotion) {
      flash.set(withSequence(withTiming(1, { duration: 90 }), withTiming(0, { duration: 700 })));
    }
    seen.current = row.picked;
  }, [row.picked, reduceMotion, flash]);
  // Part-picked: amber that keeps pulsing until the line is full. Still, when motion is reduced.
  const pulse = useSharedValue(0);
  useEffect(() => {
    cancelAnimation(pulse);
    if (tone !== "partial") pulse.set(0);
    else if (reduceMotion) pulse.set(0.7);
    else pulse.set(withRepeat(withSequence(withTiming(1, { duration: 650 }), withTiming(0.15, { duration: 650 })), -1));
    return () => cancelAnimation(pulse);
  }, [tone, reduceMotion, pulse]);
  const success = c.success;
  const tile = useAnimatedStyle(() => {
    const under = interpolateColor(pulse.get(), [0, 1], [base, hue]);
    return { backgroundColor: interpolateColor(flash.get(), [0, 1], [under, success]) };
  });

  // Reported now: whatever is left to pick on this line, plus any units short when it was paid.
  const left = Math.max(0, row.need - row.picked);
  const reportUnits = left + (shortAtPayment ? row.missing : 0);
  // Found after all: a scan that fills the line (here or on the admin) puts the question away.
  const canAsk = row.canReport && !looking && reportUnits > 0;
  if (finding && !canAsk) {
    setFinding(false);
    setReason(null);
  }
  const reasonWord = (r: ShortfallReason | null) => (r === "out_of_stock" ? "out of stock" : "missing");

  const settledWord = row.choice === "alternative" ? "swapped" : row.choice === "refund" ? "refunded" : "settled";
  const waitingNote = `${row.missing} ${reasonWord(row.reason)} · ${row.choice === "wait" ? "waiting for stock" : "the customer is choosing"}`;
  const status = complete
    ? row.missing > 0
      ? `All in the box · ${row.missing} ${settledWord}`
      : "All in the box"
    : row.waiting
      ? row.picked > 0
        ? `${row.picked} in the box · ${waitingNote}`
        : waitingNote
      : nothing
        ? `${row.missing} ${reasonWord(row.reason)} · ${settledWord}`
        : row.picked > 0
          ? `${row.picked} of ${row.need} in the box`
          : looking
            ? "Not picked yet"
            : "Scan to count";

  return (
    <Animated.View
      layout={LinearTransition.duration(motion.duration.slow)}
      style={[styles.line, !first && { borderTopColor: c.line, borderTopWidth: StyleSheet.hairlineWidth }, tile]}
    >
      <Press
        accessibilityLabel={`${row.name}: ${Math.min(row.picked, row.need)} of ${outOf}. Show details`}
        accessibilityHint="Opens the item's photos, codes and details"
        onPress={onOpen}
        scaleTo={0.99}
        style={styles.lineTop}
      >
        <View style={[styles.thumb, { backgroundColor: c.tintSand }]}>
          {row.image ? (
            <Image source={{ uri: row.image }} style={StyleSheet.absoluteFill} contentFit="contain" transition={motion.duration.quick} />
          ) : null}
        </View>
        <View style={styles.flex}>
          {row.insteadOf ? (
            <Text size="caption" weight="extrabold" color={onSolid ? "paper" : "pink"} uppercase trackingEm={0.1} numberOfLines={1}>
              {`Instead of ${row.insteadOf}`}
            </Text>
          ) : null}
          <Text size="label" weight="semibold" color={onSolid ? "paper" : "ink"} numberOfLines={2} strike={nothing}>
            {row.name}
          </Text>
          <Text size="small" color={onSolid ? "paper" : "muted"} numberOfLines={1}>
            {row.shelf ? (
              <Text size="small" weight="extrabold" color={onSolid ? "paper" : "ink"}>
                {`Shelf ${row.shelf} · `}
              </Text>
            ) : null}
            {`${row.sku}${row.option ? ` · ${row.option}` : ""}`}
          </Text>
          <Text
            size="small"
            weight="bold"
            color={onSolid ? "paper" : row.reason ? "error" : shortAtPayment ? "warning" : row.picked > 0 ? "ink" : "muted"}
          >
            {shortAtPayment && !complete ? `${row.missing} short when paid · ${status.toLowerCase()}` : status}
          </Text>
        </View>
        <View style={styles.count}>
          {complete ? <CheckIcon color={c.paper} size={icon.lg} strokeWidth={3} /> : null}
          <Text
            size="heading"
            weight="extrabold"
            numeric
            color={onSolid ? "paper" : "ink"}
            accessibilityLabel={`${row.picked} of ${outOf}`}
          >
            {`${Math.min(row.picked, row.need)}/${outOf}`}
          </Text>
        </View>
      </Press>

      {canAsk && !finding ? (
        <Press
          accessibilityLabel={`Can't find ${row.name}`}
          onPress={() => setFinding(true)}
          style={[styles.findButton, { backgroundColor: alpha(c.error, 0.1) }]}
        >
          <Text size="small" weight="bold" color="error">
            {shortAtPayment ? "Report the shortage" : "Can't find it?"}
          </Text>
        </Press>
      ) : null}

      {finding && canAsk ? (
        <View style={[styles.finding, { backgroundColor: c.tintSand }]}>
          <Text size="label" weight="bold">
            {row.alternative
              ? `Can't find ${reportUnits === 1 ? "it" : `the other ${reportUnits}`}?`
              : `What's wrong with the ${reportUnits === 1 ? "last one" : `other ${reportUnits}`}?`}
          </Text>
          {(["missing", "out_of_stock"] as const).map((r) => {
            const on = reason === r;
            return (
              <Press
                key={r}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                accessibilityLabel={r === "missing" ? "Missing" : "Out of stock"}
                onPress={() => setReason(r)}
                scaleTo={0.99}
                style={[styles.option, { borderTopColor: c.line }]}
              >
                <View style={[styles.radio, { borderColor: on ? c.ink : c.lineStrong }]}>
                  {on ? <View style={[styles.radioDot, { backgroundColor: c.ink }]} /> : null}
                </View>
                <View style={styles.flex}>
                  <Text size="label" weight="bold">
                    {r === "missing" ? "Missing" : "Out of stock"}
                  </Text>
                  <Text size="small" color="inkSoft">
                    {r === "missing"
                      ? `Not where it should be. Stock drops by ${reportUnits === 1 ? "this 1 unit" : `these ${reportUnits} units`}.`
                      : "The shelf is empty. Stock goes to 0, so the store stops selling it."}
                  </Text>
                </View>
              </Press>
            );
          })}
          <Text size="small" color="muted">
            {row.alternative
              ? `The swap is cancelled${row.picked > 0 ? `, so put the ${row.picked} in the box back on the shelf` : ""}. The box waits while the customer chooses again.`
              : "Either way the box waits, and the customer chooses: wait for stock or a refund."}
          </Text>
          <View style={styles.findingActions}>
            <Press
              accessibilityLabel="Report it"
              disabled={!reason || reporting}
              haptic
              onPress={() => {
                if (!reason) return;
                onReport(left, reason);
                setFinding(false);
                setReason(null);
              }}
              style={[styles.reportButton, { backgroundColor: reason ? c.ink : c.line }]}
            >
              <Text size="label" weight="bold" color={reason ? "paper" : "muted"} align="center">
                {reporting ? "Reporting…" : reason ? `Report ${reasonWord(reason)}` : "Choose one"}
              </Text>
            </Press>
            <Press
              accessibilityLabel="Cancel"
              onPress={() => {
                setFinding(false);
                setReason(null);
              }}
              style={styles.cancel}
            >
              <Text size="label" weight="semibold" color="muted">
                Cancel
              </Text>
            </Press>
          </View>
        </View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  pad: { padding: space[6], gap: space[3] },
  body: { paddingHorizontal: space[5], gap: space[3] },
  said: { paddingTop: space[1] },
  miss: { borderLeftWidth: 3, paddingLeft: space[5], paddingVertical: space[3], gap: space[4], marginVertical: space[2] },
  typedAnswer: { gap: space[2], marginBottom: space[2] },
  typeRowWrong: { borderWidth: 2 },
  typeRow: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: radius.field,
    paddingLeft: space[4],
    height: control.field,
  },
  typeInput: { flex: 1, fontFamily: font.semibold, fontSize: typeScale.label.size, height: "100%" },
  typeButton: {
    height: control.field - space[2],
    marginRight: space[1],
    paddingHorizontal: space[5],
    borderRadius: radius.field - space[1],
    alignItems: "center",
    justifyContent: "center",
  },
  progressHead: { flexDirection: "row", alignItems: "baseline", gap: space[2], marginTop: space[3] },
  track: { height: space[1] + space.half, borderRadius: radius.pill, overflow: "hidden" },
  fill: { height: "100%", borderRadius: radius.pill },
  // Flat rows straight on the paper, edge to edge, split by hairline rules.
  line: { marginHorizontal: -space[5], paddingHorizontal: space[5], paddingVertical: space[4], gap: space[2] },
  count: { alignItems: "flex-end", gap: space[1] },
  option: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: space[3],
    paddingVertical: space[3],
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  radio: {
    width: space[5],
    height: space[5],
    marginTop: space.half,
    borderRadius: radius.pill,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  radioDot: { width: space[2], height: space[2], borderRadius: radius.pill },
  lineTop: { flexDirection: "row", gap: space[3], alignItems: "center" },
  thumb: { width: space[12] + space[2], height: space[12] + space[2], borderRadius: radius.field, overflow: "hidden" },
  // A soft field, no border: clearly a button, quieter than the scan.
  findButton: {
    alignSelf: "flex-start",
    minHeight: control.pill,
    justifyContent: "center",
    paddingHorizontal: space[4],
    paddingVertical: space[2],
    borderRadius: radius.field,
  },
  // A calm warm field under the row, edge to edge: no border, no rounded box.
  finding: {
    gap: space[3],
    marginHorizontal: -space[5],
    marginBottom: -space[4],
    marginTop: space[1],
    paddingHorizontal: space[5],
    paddingTop: space[5],
    paddingBottom: space[6],
  },
  // Full width and free to grow: a long label or large text wraps instead of being cut off.
  findingActions: { marginTop: space[2], gap: space[1] },
  reportButton: {
    minHeight: control.button,
    paddingHorizontal: space[5],
    paddingVertical: space[3],
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  cancel: { minHeight: control.round, alignItems: "center", justifyContent: "center" },
  bar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: space[3],
    paddingHorizontal: space[5],
    gap: space[2],
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  packButton: { height: control.button, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  scanButton: { flexDirection: "row", gap: space[2] },
  weighedRow: { flexDirection: "row", alignItems: "center", gap: space[3] },
  change: { minHeight: control.round, justifyContent: "center", paddingHorizontal: space[2] },
  hidden: { opacity: 0, pointerEvents: "none" },
});
