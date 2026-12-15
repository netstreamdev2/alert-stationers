import type { ReactNode } from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import Animated, { SlideInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Press } from "@/components/press";
import { Text } from "@/components/text";
import { alpha, control, motion, radius, space, useColors } from "@/theme";

/**
 * One question, asked from the bottom of the screen where a thumb already is: a big yes, an optional
 * second way, and a quiet no. Used instead of the phone's own dialogs. A tap above it, or the back
 * gesture, means no.
 */
export function ChoiceSheet({
  open,
  onClose,
  top,
  title,
  body,
  error,
  busy = false,
  yes,
  other,
  no,
}: {
  open: boolean;
  onClose: () => void;
  top?: ReactNode;
  title: string;
  body: string;
  error?: string | null;
  busy?: boolean;
  /** `stay` keeps the sheet up while the answer is on its way; the caller closes it. */
  yes: { label: string; onPress: () => void; stay?: boolean };
  other?: { label: string; onPress: () => void };
  no: string;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const close = () => {
    if (!busy) onClose();
  };
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={close} statusBarTranslucent navigationBarTranslucent>
      <Pressable accessibilityLabel={no} style={[StyleSheet.absoluteFill, { backgroundColor: alpha(c.ink, 0.45) }]} onPress={close} />
      <Animated.View
        entering={SlideInDown.duration(motion.duration.base)}
        accessibilityViewIsModal
        style={[styles.sheet, { backgroundColor: c.paper, paddingBottom: insets.bottom + space[4] }]}
      >
        <View style={[styles.handle, { backgroundColor: c.lineStrong }]} />
        {top}
        <View style={styles.words}>
          <Text size="hero" weight="extrabold" display accessibilityRole="header">
            {title}
          </Text>
          <Text size="bodyLg" color="inkSoft">
            {body}
          </Text>
          {error ? (
            <Text size="label" weight="bold" color="error" accessibilityLiveRegion="assertive">
              {error}
            </Text>
          ) : null}
        </View>
        <View style={styles.answers}>
          <Press
            accessibilityLabel={yes.label}
            accessibilityState={{ busy }}
            disabled={busy}
            haptic
            scaleTo={0.98}
            onPress={() => {
              if (!yes.stay) onClose();
              yes.onPress();
            }}
            style={[styles.answer, { backgroundColor: c.brand }]}
          >
            <Text size="label" weight="bold" color="onBrand">
              {busy ? "One moment…" : yes.label}
            </Text>
          </Press>
          {other ? (
            <Press
              accessibilityLabel={other.label}
              disabled={busy}
              scaleTo={0.98}
              onPress={() => {
                onClose();
                other.onPress();
              }}
              style={[styles.answer, styles.outline, { borderColor: c.lineStrong }]}
            >
              <Text size="label" weight="bold">
                {other.label}
              </Text>
            </Press>
          ) : null}
          <Press accessibilityLabel={no} disabled={busy} onPress={close} style={styles.quiet}>
            <Text size="label" weight="semibold" color="muted">
              {no}
            </Text>
          </Press>
        </View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    paddingTop: space[3],
    paddingHorizontal: space[6],
    gap: space[4],
  },
  handle: { alignSelf: "center", width: space[10], height: space[1], borderRadius: radius.pill },
  words: { gap: space[2] },
  answers: { gap: space[2], marginTop: space[2] },
  answer: {
    minHeight: control.button,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: space[5],
  },
  outline: { borderWidth: 1 },
  quiet: { minHeight: control.round, alignItems: "center", justifyContent: "center" },
});
