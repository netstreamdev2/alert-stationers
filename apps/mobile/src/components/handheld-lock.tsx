import { Image } from "expo-image";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { AppState, BackHandler, StyleSheet, TextInput, View } from "react-native";
import Animated, { FadeIn, FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { RoundButton } from "@/components/chrome";
import { FormScroll } from "@/components/form-scroll";
import { ArrowLeftIcon, ChevronRightIcon, PlusIcon, SearchIcon } from "@/components/icons";
import { PinPad } from "@/components/pin-pad";
import { Press } from "@/components/press";
import { StaffAvatar } from "@/components/staff-avatar";
import { Text } from "@/components/text";
import { IDLE_LOCK_MS, idleFor, stillHere, useHandheld, useHandheldState, useRemovedByOwner, type Gone, type Person, type UnlockResult } from "@/lib/handheld";
import { control, font, icon, motion, radius, space, type as typeScale, useColors } from "@/theme";

const IDLE_CHECK_MS = 15_000;

/** Covers everything in Alert Picker until someone picks their name and enters their PIN. */
export function HandheldLock() {
  const c = useColors();
  const { phase, people } = useHandheldState();
  const { lock, removed } = useHandheld();
  const [chosen, setChosen] = useState<Person | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const locked = phase === "locked";
  useRemovedByOwner(() => {
    setNotice(GONE.removed);
    setChosen(null);
    void removed();
  });

  // Put down and forgotten: it locks itself.
  useEffect(() => {
    if (phase !== "open" && phase !== "setup") return;
    stillHere();
    const check = () => {
      if (idleFor() > IDLE_LOCK_MS) void lock();
    };
    const timer = setInterval(check, IDLE_CHECK_MS);
    const subscription = AppState.addEventListener("change", (s) => s === "active" && check());
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
    // `lock` is new each render but always does the same thing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // Whatever was open belonged to the last person.
  useEffect(() => {
    if (locked && router.canDismiss()) router.dismissAll();
  }, [locked]);

  useEffect(() => {
    if (!locked || !chosen) return;
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      setChosen(null);
      return true;
    });
    return () => back.remove();
  }, [locked, chosen]);

  if (phase === "open" || phase === "setup") return null;
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: c.paper }]} accessibilityViewIsModal>
      {phase === "loading" ? null : chosen ? (
        <EnterPin
          key={chosen.id}
          person={chosen}
          onBack={() => setChosen(null)}
          onOpen={() => setChosen(null)}
          onGone={(text) => {
            setNotice(text);
            setChosen(null);
          }}
        />
      ) : (
        <WhoIsPicking
          people={people}
          notice={notice}
          onChoose={(p) => {
            setNotice(null);
            setChosen(p);
          }}
        />
      )}
    </View>
  );
}

function WhoIsPicking({ people, notice, onChoose }: { people: Person[]; notice: string | null; onChoose: (p: Person) => void }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { startSetup } = useHandheld();
  const [query, setQuery] = useState("");
  const wanted = query.trim().toLowerCase();
  const shown = people.filter((p) => p.name.toLowerCase().includes(wanted));
  const addMe = async () => {
    await startSetup();
    router.push("/sign-in?next=/pick");
  };
  return (
    <FormScroll style={{ ...styles.who, paddingTop: insets.top + space[6] }} paddingBottom={insets.bottom + space[8]}>
      <Image source={require("@/assets/brand/logo-badge.svg")} style={styles.badge} contentFit="contain" accessibilityLabel="Alert Stationers" />
      <Text size="hero" weight="extrabold" display accessibilityRole="header">
        Who&rsquo;s{" "}
        <Text accent size="hero" color="pink">
          picking?
        </Text>
      </Text>
      {notice ? (
        <Text size="label" weight="semibold" color="error" accessibilityLiveRegion="polite">
          {notice}
        </Text>
      ) : null}

      {people.length > 0 ? (
        <View style={[styles.search, { borderBottomColor: c.ink }]}>
          <SearchIcon color={c.muted} size={icon.md} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Find your name"
            placeholderTextColor={c.muted}
            selectionColor={c.pink}
            autoCorrect={false}
            autoCapitalize="words"
            returnKeyType="search"
            accessibilityLabel="Find your name"
            style={[styles.searchInput, { color: c.ink }]}
          />
        </View>
      ) : (
        <Text size="bodyLg" color="inkSoft">
          Nobody is set up on this handheld yet. Add yourself once, and after that it&rsquo;s just your name and a PIN.
        </Text>
      )}

      <View>
        {shown.map((p, i) => (
          <Animated.View key={p.id} entering={FadeInDown.delay(Math.min(i, 8) * 40).duration(motion.duration.base)}>
            <Press
              accessibilityLabel={p.name}
              accessibilityHint="Then enter your PIN"
              haptic
              scaleTo={0.98}
              onPress={() => onChoose(p)}
              style={[styles.person, { borderBottomColor: c.line }]}
            >
              <StaffAvatar avatar={p.avatar} size={control.button} />
              <Text size="heading" weight="bold" display numberOfLines={2} style={styles.flex}>
                {p.name}
              </Text>
              <ChevronRightIcon color={c.muted} size={icon.md} />
            </Press>
          </Animated.View>
        ))}
        {people.length > 0 && shown.length === 0 ? (
          <Text size="bodyLg" color="muted" style={styles.none}>
            {`Nobody called "${query.trim()}" on this handheld.`}
          </Text>
        ) : null}
        <Press accessibilityLabel="Add me to this handheld" haptic scaleTo={0.98} onPress={() => void addMe()} style={styles.person}>
          <View style={styles.add}>
            <PlusIcon color={c.pink} size={icon.xl} strokeWidth={2.25} />
          </View>
          <View style={styles.flex}>
            <Text size="title" weight="bold" color="pink">
              Add me
            </Text>
            <Text size="small" color="muted">
              Once, with your staff email and authenticator
            </Text>
          </View>
        </Press>
      </View>
    </FormScroll>
  );
}

const GONE: Record<Gone, string> = {
  removed: "The owner took you off this handheld.",
  misses: "Too many wrong tries, so that PIN is switched off. Tap Add me to set up again.",
  weekly: "It's been a week, so it's time for a full sign-in. Tap Add me.",
  ended: "That sign-in has ended. Tap Add me to set up again.",
};

function EnterPin({ person, onBack, onOpen, onGone }: { person: Person; onBack: () => void; onOpen: () => void; onGone: (text: string) => void }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { unlock } = useHandheld();
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [misses, setMisses] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const first = person.name.split(" ")[0] ?? person.name;

  const answer = (result: UnlockResult) => {
    if (result.ok) return onOpen();
    if (result.reason === "wrong") {
      setMisses((n) => n + 1);
      setMessage(`That's not it. ${result.left} ${result.left === 1 ? "try" : "tries"} left.`);
    } else if (result.reason === "offline") setMessage("We can't reach the store's system. Check the Wi-Fi and try again.");
    else onGone(GONE[result.reason]);
  };
  const submit = async (value: string) => {
    setBusy(true);
    setMessage(null);
    const result = await unlock(person, value).catch((): UnlockResult => ({ ok: false, reason: "offline" }));
    setPin("");
    setBusy(false);
    answer(result);
  };

  return (
    <View style={[styles.enter, { paddingTop: insets.top + space[2], paddingBottom: insets.bottom + space[4] }]}>
      <View style={styles.enterBack}>
        <RoundButton label="Not you? Choose another name" onPress={onBack}>
          <ArrowLeftIcon color={c.ink} size={icon.md} />
        </RoundButton>
      </View>
      <View style={styles.enterWho}>
        <Animated.View entering={FadeInDown.duration(motion.duration.slow)}>
          <StaffAvatar avatar={person.avatar} size={space[16] + space[10]} />
        </Animated.View>
        <Text size="hero" weight="extrabold" display align="center" numberOfLines={1} accessibilityRole="header">
          {`Hi, ${first}`}
        </Text>
        <Animated.View key={message ?? "hint"} entering={FadeIn.duration(motion.duration.quick)}>
          <Text size="label" weight="semibold" align="center" color={message ? "error" : "muted"} accessibilityLiveRegion="polite">
            {busy ? "Opening…" : (message ?? "Enter your PIN")}
          </Text>
        </Animated.View>
      </View>
      <PinPad value={pin} onChange={setPin} onDone={(v) => void submit(v)} busy={busy} misses={misses} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: space.half },
  who: { paddingHorizontal: space[6], gap: space[4] },
  badge: { width: space[16], height: space[16] },
  search: { flexDirection: "row", alignItems: "center", gap: space[3], borderBottomWidth: 2, minHeight: control.field },
  searchInput: { flex: 1, fontFamily: font.semibold, fontSize: typeScale.title.size, paddingVertical: space[2] },
  person: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[4],
    paddingVertical: space[3],
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "transparent",
  },
  add: { width: control.button, height: control.button, alignItems: "center", justifyContent: "center", borderRadius: radius.field },
  none: { paddingVertical: space[6] },
  enter: { flex: 1, paddingHorizontal: space[6], justifyContent: "space-between" },
  enterBack: { alignSelf: "flex-start" },
  enterWho: { alignItems: "center", gap: space[2] },
});
