import {
  BLANK_BOX,
  boxesFromDrafts,
  MAX_BOXES,
  PACKING_BOXES,
  type BoxDraft,
  type PackingBoxKey,
  type RecordedBox,
} from "@alert/core/courier";
import { useEffect, useEffectEvent, useRef, useState, type ComponentRef } from "react";
import { BackHandler, Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from "react-native";
import Animated, { FadeIn, FadeOut, SlideInDown, SlideOutDown, useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Press } from "@/components/press";
import { Text } from "@/components/text";
import { useKeyboardHeight } from "@/lib/keyboard";
import { alpha, control, font, motion, radius, space, type as typeScale, useColors } from "@/theme";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type Size = PackingBoxKey | "other";
const SIZES: { key: Size; label: string }[] = [
  ...PACKING_BOXES.map((b) => ({ key: b.key, label: b.label.replace(" box", "") })),
  { key: "other", label: "Other" },
];
const SIDES = [
  { key: "l", label: "Length" },
  { key: "w", label: "Width" },
  { key: "h", label: "Height" },
] as const;
const sideChange = (key: (typeof SIDES)[number]["key"], v: string): Partial<BoxDraft> =>
  key === "l" ? { l: v } : key === "w" ? { w: v } : { h: v };

export interface WeighSheetProps {
  open: boolean;
  /** Where to begin: the boxes already recorded, or the sizes the items in the box suggest. */
  start: BoxDraft[];
  saving: boolean;
  /** The database's answer when saving didn't work. */
  error: string | null;
  onSave: (boxes: RecordedBox[]) => void;
  onClose: () => void;
}

/**
 * Weighing a courier order's boxes, from the bottom of the pick screen: each box's size (a standard
 * box, or its own sides) and its weight on the scale, packing and all. The weight field is ready to
 * type in as it opens, and the keyboard's Done saves, so one box is: open, type the weight, done.
 *
 * Drawn over the pick screen rather than in a window of its own, so the keyboard lifts it the same
 * way it lifts the screen (lib/keyboard), and the phone's back gesture closes it.
 */
export function WeighSheet(props: WeighSheetProps) {
  // Mounted only while open, so every opening starts again from `start`.
  return props.open ? <Sheet {...props} /> : null;
}

function Sheet({ start, saving, error, onSave, onClose }: WeighSheetProps) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const keyboard = useKeyboardHeight();
  const reduceMotion = useReducedMotion();
  const [drafts, setDrafts] = useState<BoxDraft[]>(() => (start.length > 0 ? start.slice(0, MAX_BOXES) : [BLANK_BOX]));
  const [problem, setProblem] = useState<string | null>(null);
  const [focused, setFocused] = useState<number | null>(null);
  // The weight still to type gets the cursor once the sheet has slid in; a box just added gets it
  // next. Focused mid-animation, a field gets the cursor but not the keyboard on a slower handheld
  // (the Urovo DT50), so focusing waits.
  const [focusNext, setFocusNext] = useState<{ index: number; afterMs: number } | null>(() => {
    const index = drafts.findIndex((d) => d.kg.trim() === "");
    return index >= 0 ? { index, afterMs: motion.duration.slow } : null;
  });
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const weights = useRef<(ComponentRef<typeof TextInput> | null)[]>([]);
  // Where each box sits in the list, and where its weight field ends inside it, to keep the
  // field being typed in clear of the keyboard.
  const boxTop = useRef<number[]>([]);
  const fieldBottom = useRef<number[]>([]);
  const viewHeight = useRef(0);

  const back = useEffectEvent(() => {
    if (!saving) onClose();
  });
  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      back();
      return true;
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!focusNext) return;
    const timer = setTimeout(() => {
      weights.current[focusNext.index]?.focus();
      setFocusNext(null);
    }, focusNext.afterMs);
    return () => clearTimeout(timer);
  }, [focusNext]);

  useEffect(() => {
    if (focused === null || keyboard === 0) return;
    // Next frame: the sheet has to shrink above the keyboard before there's anywhere to scroll to.
    const frame = requestAnimationFrame(() => {
      const top = boxTop.current[focused] ?? 0;
      const bottom = top + (fieldBottom.current[focused] ?? 0);
      // The whole box when it fits, otherwise just enough to show the field.
      const y = bottom - top <= viewHeight.current ? top : bottom - viewHeight.current + space[3];
      scroll.current?.scrollTo({ y: Math.max(0, y), animated: !reduceMotion });
    });
    return () => cancelAnimationFrame(frame);
  }, [focused, keyboard, reduceMotion]);

  const several = drafts.length > 1;
  const set = (i: number, change: Partial<BoxDraft>) => {
    setProblem(null);
    setDrafts((all) => all.map((d, j) => (j === i ? { ...d, ...change } : d)));
  };
  const save = () => {
    const boxes = boxesFromDrafts(drafts);
    if (typeof boxes === "string") {
      setProblem(boxes);
      return;
    }
    setProblem(null);
    onSave(boxes);
  };
  const close = () => {
    if (!saving) onClose();
  };
  const saveLabel = several ? `Save ${drafts.length} boxes` : "Save the box";
  const shown = problem ?? error;

  return (
    <View style={StyleSheet.absoluteFill}>
      <AnimatedPressable
        entering={FadeIn.duration(motion.duration.quick)}
        exiting={FadeOut.duration(motion.duration.quick)}
        accessibilityLabel="Close"
        accessibilityRole="button"
        onPress={close}
        style={[StyleSheet.absoluteFill, { backgroundColor: alpha(c.ink, 0.45) }]}
      />
      <Animated.View
        entering={SlideInDown.duration(motion.duration.base)}
        exiting={SlideOutDown.duration(motion.duration.quick)}
        accessibilityViewIsModal
        style={[
          styles.sheet,
          {
            backgroundColor: c.paper,
            maxHeight: height - insets.top - space[4],
            paddingBottom: (keyboard > 0 ? keyboard : insets.bottom) + space[4],
          },
        ]}
      >
        <View style={[styles.handle, { backgroundColor: c.lineStrong }]} />
        <View style={styles.words}>
          <Text size="hero" weight="extrabold" display accessibilityRole="header">
            {several ? "Weigh the boxes" : "Weigh the box"}
          </Text>
          {/* While typing, the instructions step aside so the box sizes stay in view above the keyboard. */}
          {keyboard > 0 ? null : (
            <Text size="bodyLg" color="inkSoft">
              {several
                ? "Put each one on the scale, packing and all. Their sizes and weights go to the courier."
                : "Close it up and put it on the scale, packing and all. Its size and weight go to the courier."}
            </Text>
          )}
        </View>

        <ScrollView
          ref={scroll}
          style={styles.middle}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          onLayout={(e) => {
            viewHeight.current = e.nativeEvent.layout.height;
          }}
        >
          {drafts.map((d, i) => {
            const which = several ? `box ${i + 1}` : "the box";
            const preset = PACKING_BOXES.find((b) => b.key === d.size);
            const last = i === drafts.length - 1;
            return (
              <View
                // Boxes are only ever added at the end or removed, and every field is controlled.
                key={i}
                onLayout={(e) => {
                  boxTop.current[i] = e.nativeEvent.layout.y;
                }}
                style={[styles.box, several && styles.boxApart, i > 0 && { borderTopColor: c.line, borderTopWidth: StyleSheet.hairlineWidth }]}
              >
                {several ? (
                  <View style={styles.boxHead}>
                    <Text size="label" weight="extrabold">
                      {`Box ${i + 1}`}
                    </Text>
                    <Press
                      accessibilityLabel={`Remove box ${i + 1}`}
                      disabled={saving}
                      onPress={() => {
                        setProblem(null);
                        setDrafts((all) => all.filter((_, j) => j !== i));
                      }}
                      style={styles.textButton}
                    >
                      <Text size="small" weight="semibold" color="muted">
                        Remove
                      </Text>
                    </Press>
                  </View>
                ) : null}

                <View style={styles.sizes} accessibilityRole="radiogroup" accessibilityLabel={`Size of ${which}`}>
                  {SIZES.map((s) => {
                    const on = s.key === d.size;
                    return (
                      <Press
                        key={s.key}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: on, selected: on }}
                        accessibilityLabel={s.key === "other" ? "Another size" : `${s.label} box`}
                        onPress={() => set(i, { size: s.key })}
                        haptic
                        scaleTo={0.96}
                        style={[styles.size, on ? { backgroundColor: c.ink, borderColor: c.ink } : { borderColor: c.lineStrong }]}
                      >
                        <Text size="label" weight={on ? "bold" : "semibold"} color={on ? "paper" : "ink"} align="center">
                          {s.label}
                        </Text>
                      </Press>
                    );
                  })}
                </View>

                {preset ? (
                  <Text size="small" color="muted" numeric>
                    {`${preset.lengthCm} × ${preset.widthCm} × ${preset.heightCm} cm`}
                  </Text>
                ) : (
                  <View style={styles.sides}>
                    {SIDES.map((side) => (
                      <View key={side.key} style={styles.side}>
                        <Text size="small" weight="semibold">
                          {`${side.label} (cm)`}
                        </Text>
                        <TextInput
                          value={d[side.key]}
                          onChangeText={(v) => set(i, sideChange(side.key, v))}
                          keyboardType="number-pad"
                          maxLength={3}
                          accessibilityLabel={`${side.label} of ${which}, in centimetres`}
                          placeholderTextColor={c.muted}
                          selectionColor={c.pink}
                          onFocus={() => setFocused(i)}
                          style={[styles.sideInput, { color: c.ink, backgroundColor: c.surface, borderColor: c.lineStrong }]}
                        />
                      </View>
                    ))}
                  </View>
                )}

                <View
                  style={styles.weight}
                  onLayout={(e) => {
                    fieldBottom.current[i] = e.nativeEvent.layout.y + e.nativeEvent.layout.height;
                  }}
                >
                  <Text size="small" weight="semibold">
                    Weight on the scale
                  </Text>
                  <View style={[styles.weightField, { backgroundColor: c.surface, borderColor: c.lineStrong }]}>
                    <TextInput
                      ref={(el) => {
                        weights.current[i] = el;
                      }}
                      value={d.kg}
                      onChangeText={(kg) => set(i, { kg })}
                      keyboardType="decimal-pad"
                      maxLength={8}
                      placeholder="0.00"
                      placeholderTextColor={c.muted}
                      selectionColor={c.pink}
                      accessibilityLabel={`Weight of ${which}, in kilograms`}
                      returnKeyType={last ? "done" : "next"}
                      // Done on the last box saves; on the others it moves to the next weight.
                      submitBehavior={last ? "blurAndSubmit" : "submit"}
                      onSubmitEditing={() => (last ? save() : weights.current[i + 1]?.focus())}
                      onFocus={() => setFocused(i)}
                      style={[styles.weightInput, { color: c.ink }]}
                    />
                    <Text size="title" weight="bold" color="muted">
                      kg
                    </Text>
                  </View>
                </View>
              </View>
            );
          })}

          {drafts.length < MAX_BOXES ? (
            <Press
              accessibilityLabel="Add another box"
              disabled={saving}
              onPress={() => {
                setProblem(null);
                setDrafts((all) => [...all, BLANK_BOX]);
                setFocusNext({ index: drafts.length, afterMs: motion.duration.quick });
              }}
              style={styles.textButton}
            >
              <Text size="label" weight="bold" color="pink">
                + Another box
              </Text>
            </Press>
          ) : null}
        </ScrollView>

        <View style={styles.footer}>
          {shown ? (
            <Text size="label" weight="bold" color="error" accessibilityLiveRegion="assertive">
              {shown}
            </Text>
          ) : null}
          <Press
            accessibilityLabel={saveLabel}
            accessibilityState={{ busy: saving }}
            disabled={saving}
            haptic
            scaleTo={0.98}
            onPress={save}
            style={[styles.save, { backgroundColor: c.brand }]}
          >
            <Text size="label" weight="bold" color="onBrand">
              {saving ? "Saving…" : saveLabel}
            </Text>
          </Press>
          {/* While typing there's no room to spare on a small handheld; back, or a tap above, still closes it. */}
          {keyboard > 0 ? null : (
            <Press accessibilityLabel="Cancel" disabled={saving} onPress={close} style={styles.quiet}>
              <Text size="label" weight="semibold" color="muted">
                Cancel
              </Text>
            </Press>
          )}
        </View>
      </Animated.View>
    </View>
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
  // Shrinks first when the keyboard is up, so the title and Save stay in view.
  middle: { flexGrow: 0, flexShrink: 1 },
  list: { gap: space[2] },
  box: { gap: space[3] },
  boxApart: { paddingVertical: space[3] },
  boxHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  // One row when the words fit; with large text the choices wrap instead of being cut off.
  sizes: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  // The chosen one is solid ink.
  size: {
    flexGrow: 1,
    minHeight: control.round,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: space[2],
  },
  sides: { flexDirection: "row", gap: space[2] },
  side: { flex: 1, gap: space[1] + space.half },
  sideInput: {
    height: control.field,
    borderRadius: radius.field,
    borderWidth: 1,
    paddingHorizontal: space[3],
    fontFamily: font.semibold,
    fontSize: typeScale.lead.size,
  },
  weight: { gap: space[1] + space.half },
  weightField: {
    flexDirection: "row",
    alignItems: "center",
    height: control.button,
    borderRadius: radius.field,
    borderWidth: 1,
    paddingHorizontal: space[4],
    gap: space[2],
  },
  weightInput: { flex: 1, height: "100%", fontFamily: font.extrabold, fontSize: typeScale.heading.size },
  textButton: { alignSelf: "flex-start", minHeight: control.round, justifyContent: "center" },
  footer: { gap: space[2] },
  save: {
    minHeight: control.button,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: space[5],
  },
  quiet: { minHeight: control.round, alignItems: "center", justifyContent: "center" },
});
