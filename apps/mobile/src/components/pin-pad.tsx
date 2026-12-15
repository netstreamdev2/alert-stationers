import { StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming } from "react-native-reanimated";
import { useEffect } from "react";
import { PIN_LENGTH } from "@/lib/handheld";
import { control, font, space, type as typeScale, useColors } from "@/theme";
import { Press } from "./press";
import { Text } from "./text";

const ROWS = [
  ["1", "2", "3"],
  ["4", "5", "6"],
  ["7", "8", "9"],
  ["", "0", "back"],
] as const;

/**
 * A 4-digit PIN on the app's own big keys, so no keyboard covers the screen and gloved thumbs hit
 * them. `onDone` fires on the last digit. `misses` going up shakes the marks.
 */
export function PinPad({
  value,
  onChange,
  onDone,
  busy = false,
  misses = 0,
}: {
  value: string;
  onChange: (value: string) => void;
  onDone: (pin: string) => void;
  busy?: boolean;
  misses?: number;
}) {
  const c = useColors();
  const { height } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const x = useSharedValue(0);
  const shake = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  useEffect(() => {
    if (misses === 0 || reduceMotion) return;
    x.set(
      withSequence(
        withTiming(-10, { duration: 50 }),
        withTiming(10, { duration: 50 }),
        withTiming(-6, { duration: 50 }),
        withTiming(0, { duration: 60 }),
      ),
    );
  }, [misses, reduceMotion, x]);

  const press = (key: string) => {
    if (busy) return;
    if (key === "back") return onChange(value.slice(0, -1));
    if (value.length >= PIN_LENGTH) return;
    const next = value + key;
    onChange(next);
    if (next.length === PIN_LENGTH) onDone(next);
  };
  // Four rows share what the screen can spare, and never get smaller than a comfortable thumb.
  const keyHeight = Math.max(control.button, Math.min(space[16] + space[2], height * 0.1));

  return (
    <View style={styles.wrap}>
      <Animated.View
        style={[styles.marks, shake]}
        accessible
        accessibilityLabel={`${value.length} of ${PIN_LENGTH} digits entered`}
        accessibilityLiveRegion="polite"
      >
        {Array.from({ length: PIN_LENGTH }, (_, i) => (
          <View key={i} style={[styles.mark, { borderBottomColor: i < value.length ? c.pink : c.lineStrong }]}>
            {i < value.length ? <View style={[styles.ink, { backgroundColor: c.ink }]} /> : null}
          </View>
        ))}
      </Animated.View>
      <View>
        {ROWS.map((row) => (
          <View key={row.join()} style={styles.row}>
            {row.map((key) =>
              key === "" ? (
                <View key="gap" style={styles.key} />
              ) : (
                <Press
                  key={key}
                  accessibilityLabel={key === "back" ? "Delete the last digit" : key}
                  onPress={() => press(key)}
                  disabled={busy}
                  haptic
                  scaleTo={0.86}
                  style={[styles.key, { height: keyHeight }, busy && styles.busy]}
                >
                  {key === "back" ? (
                    <Text size="label" weight="bold" color="muted">
                      Delete
                    </Text>
                  ) : (
                    <Text size="hero" weight="bold" numeric style={styles.digit}>
                      {key}
                    </Text>
                  )}
                </Press>
              ),
            )}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space[5] },
  marks: { flexDirection: "row", justifyContent: "center", gap: space[4] },
  mark: { width: control.round, height: control.round, borderBottomWidth: 3, alignItems: "center", justifyContent: "center" },
  ink: { width: space[4], height: space[4], borderRadius: space[2] },
  row: { flexDirection: "row" },
  key: { flex: 1, alignItems: "center", justifyContent: "center" },
  digit: { fontFamily: font.bold, fontSize: typeScale.hero.size },
  busy: { opacity: 0.4 },
});
