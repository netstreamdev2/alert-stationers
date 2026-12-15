import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PinPad } from "@/components/pin-pad";
import { Press } from "@/components/press";
import { AVATAR_NAMES, StaffAvatar } from "@/components/staff-avatar";
import { Text } from "@/components/text";
import { AVATARS, isWeakPin, useHandheld, type Avatar } from "@/lib/handheld";
import { control, space, useColors } from "@/theme";

/** The last step of adding yourself to a handheld, after the full sign-in: a character and a PIN. */
export function HandheldSetup() {
  const insets = useSafeAreaInsets();
  const { finishSetup } = useHandheld();
  const [avatar, setAvatar] = useState<Avatar>("pencil");
  const [first, setFirst] = useState<string | null>(null);
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [misses, setMisses] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const refuse = (text: string) => {
    setError(text);
    setMisses((n) => n + 1);
    setPin("");
  };
  const done = async (value: string) => {
    if (first === null) {
      if (isWeakPin(value)) return refuse("Too easy to guess. Try another.");
      setError(null);
      setFirst(value);
      setPin("");
      return;
    }
    if (value !== first) {
      setFirst(null);
      return refuse("Those didn't match. Choose your PIN again.");
    }
    setBusy(true);
    const result = await finishSetup(value, avatar).catch(() => ({ ok: false as const, error: "That didn't save. Try again." }));
    setBusy(false);
    // On success this screen gives way to the orders.
    if (!result.ok) {
      setFirst(null);
      refuse(result.error);
    }
  };

  return (
    <View style={[styles.screen, { paddingBottom: insets.bottom + space[4] }]}>
      <View style={styles.top}>
        <Text size="label" weight="semibold" color="muted" align="center">
          Pick your character
        </Text>
        <View style={styles.avatars} accessibilityRole="radiogroup">
          {AVATARS.map((a) => (
            <AvatarChoice key={a} avatar={a} on={a === avatar} onPress={() => setAvatar(a)} />
          ))}
        </View>
      </View>
      <View style={styles.middle}>
        <Text size="heading" weight="extrabold" display align="center" accessibilityRole="header">
          {first === null ? "Choose a 4-digit PIN" : "Once more, to be sure"}
        </Text>
        <Text size="body" weight={error ? "semibold" : "regular"} color={error ? "error" : "muted"} align="center" accessibilityLiveRegion="polite">
          {busy ? "Saving…" : (error ?? "It opens picking for you, on this handheld only.")}
        </Text>
      </View>
      <PinPad value={pin} onChange={setPin} onDone={(v) => void done(v)} busy={busy} misses={misses} />
    </View>
  );
}

function AvatarChoice({ avatar, on, onPress }: { avatar: Avatar; on: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Press
      accessibilityRole="radio"
      accessibilityState={{ selected: on, checked: on }}
      accessibilityLabel={AVATAR_NAMES[avatar]}
      onPress={onPress}
      haptic
      style={[styles.avatar, { borderBottomColor: on ? c.pink : "transparent" }, !on && styles.off]}
    >
      <StaffAvatar avatar={avatar} size={control.round} />
    </Press>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: space[5], justifyContent: "space-between" },
  top: { gap: space[3] },
  avatars: { flexDirection: "row", justifyContent: "space-between" },
  avatar: { paddingBottom: space[2], borderBottomWidth: 3 },
  off: { opacity: 0.55 },
  middle: { gap: space[1] },
});
