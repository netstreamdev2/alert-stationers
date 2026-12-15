import { formatRand } from "@alert/core/money";
import { Image } from "expo-image";
import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { SlideInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Press } from "@/components/press";
import { Text } from "@/components/text";
import type { PickRow } from "@/lib/picking";
import { alpha, motion, radius, space, useColors } from "@/theme";

/**
 * A closer look at what to pick, in a drawer from the bottom: every photo, the codes to match, where
 * it lives and what it is. Nothing here leads out of the pick list. Close by the button, a tap above
 * the drawer, or the phone's back gesture.
 */
export function ItemDrawer({ row, onClose }: { row: PickRow | null; onClose: () => void }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={row !== null} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Pressable accessibilityLabel="Close" style={[StyleSheet.absoluteFill, { backgroundColor: alpha(c.ink, 0.45) }]} onPress={onClose} />
      {row ? (
        <Animated.View
          entering={SlideInDown.duration(motion.duration.base)}
          style={[drawerStyles.sheet, { backgroundColor: c.paper, paddingBottom: insets.bottom + space[4] }]}
          accessibilityViewIsModal
        >
          <View style={[drawerStyles.handle, { backgroundColor: c.lineStrong }]} />
          <View style={drawerStyles.head}>
            <View style={drawerStyles.flex}>
              {row.insteadOf ? (
                <Text size="caption" weight="extrabold" color="pink" uppercase trackingEm={0.12}>
                  {`Instead of ${row.insteadOf}`}
                </Text>
              ) : row.info.brand ? (
                <Text size="caption" weight="extrabold" color="pink" uppercase trackingEm={0.12}>
                  {row.info.brand}
                </Text>
              ) : null}
              <Text size="heading" weight="extrabold" display accessibilityRole="header">
                {row.name}
              </Text>
              {row.option ? (
                <View style={drawerStyles.option}>
                  {row.info.swatch ? (
                    <View style={[drawerStyles.swatch, { backgroundColor: row.info.swatch, borderColor: c.line }]} />
                  ) : null}
                  <Text size="label" weight="semibold" color="inkSoft">
                    {row.option}
                  </Text>
                </View>
              ) : null}
            </View>
            <Press accessibilityLabel="Close" onPress={onClose} style={drawerStyles.close}>
              <Text size="label" weight="bold" color="inkSoft">
                Close
              </Text>
            </Press>
          </View>

          <ScrollView contentContainerStyle={drawerStyles.body}>
            <Photos images={row.info.images} name={row.name} />

            {/* Separate lines, each with its own height: big type nested in a small line gets its top cut off on Android. */}
            <View
              style={drawerStyles.pick}
              accessible
              accessibilityLabel={`Pick ${row.need}${row.shelf ? ` from shelf ${row.shelf}` : ""}`}
            >
              <View style={drawerStyles.pickPart}>
                <Text size="bodyLg" color="muted">
                  Pick
                </Text>
                <Text size="hero" weight="extrabold" numeric>
                  {String(row.need)}
                </Text>
              </View>
              {row.shelf ? (
                <View style={drawerStyles.pickPart}>
                  <Text size="bodyLg" color="muted">
                    from shelf
                  </Text>
                  <Text size="heading" weight="extrabold">
                    {row.shelf}
                  </Text>
                </View>
              ) : null}
            </View>

            <View style={[drawerStyles.facts, { borderColor: c.line }]}>
              <Fact label="SKU" value={row.sku || "None on record"} code />
              <Fact label="Barcode" value={row.barcode ?? "None on record"} code={Boolean(row.barcode)} />
              {row.info.unitCents !== null ? <Fact label="Price each" value={formatRand(row.info.unitCents)} /> : null}
              {row.info.weightGrams ? (
                <Fact
                  label="Weight"
                  value={row.info.weightGrams >= 1000 ? `${row.info.weightGrams / 1000} kg` : `${row.info.weightGrams} g`}
                />
              ) : null}
              {row.info.dimensions ? <Fact label="Size" value={row.info.dimensions} /> : null}
              {row.info.specs.map((s) => (
                <Fact key={s.label} label={s.label} value={s.value} />
              ))}
            </View>

            {row.info.description ? (
              <Text size="bodyLg" color="inkSoft">
                {row.info.description}
              </Text>
            ) : null}
          </ScrollView>
        </Animated.View>
      ) : null}
    </Modal>
  );
}

export function Fact({ label, value, code }: { label: string; value: string; code?: boolean }) {
  const c = useColors();
  return (
    <View style={[drawerStyles.fact, { borderTopColor: c.line }]}>
      <Text size="body" color="muted">
        {label}
      </Text>
      <Text
        size={code ? "title" : "label"}
        weight={code ? "extrabold" : "semibold"}
        numeric
        trackingEm={code ? 0.08 : 0}
        style={drawerStyles.factValue}
        selectable
      >
        {value}
      </Text>
    </View>
  );
}

/** Swipe through the photos; the count says where you are. */
export function Photos({ images, name }: { images: string[]; name: string }) {
  const c = useColors();
  const { width } = useWindowDimensions();
  const size = width - SIDE * 2;
  const [at, setAt] = useState(0);
  if (images.length === 0) {
    return (
      <View style={[drawerStyles.photo, { width: size, height: size * 0.75, backgroundColor: c.tintSand }]}>
        <Text size="label" weight="semibold" color="muted">
          No photo yet
        </Text>
      </View>
    );
  }
  return (
    <View>
      <ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => setAt(Math.round(e.nativeEvent.contentOffset.x / size))}
        accessibilityLabel={`Photos of ${name}`}
        style={{ width: size }}
      >
        {images.map((src, i) => (
          <View key={src} style={[drawerStyles.photo, { width: size, height: size * 0.75, backgroundColor: c.tintSand }]}>
            <Image
              source={{ uri: src }}
              style={StyleSheet.absoluteFill}
              contentFit="contain"
              transition={motion.duration.quick}
              accessibilityLabel={i === 0 ? name : `${name}, photo ${i + 1}`}
            />
          </View>
        ))}
      </ScrollView>
      {images.length > 1 ? (
        <Text size="small" weight="bold" color="muted" numeric align="right" style={drawerStyles.counter}>
          {`${at + 1} / ${images.length}`}
        </Text>
      ) : null}
    </View>
  );
}

/** The drawer's side margin: roomier than the screens behind it. */
const SIDE = space[6];

export const drawerStyles = StyleSheet.create({
  sheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: "88%",
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    paddingTop: space[3],
  },
  handle: { alignSelf: "center", width: space[10], height: space[1], borderRadius: radius.pill, marginBottom: space[4] },
  head: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: space[4],
    paddingHorizontal: SIDE,
    paddingTop: space[1],
    paddingBottom: space[5],
  },
  flex: { flex: 1, gap: space[2] },
  pick: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: space[5], rowGap: space[2] },
  pickPart: { flexDirection: "row", alignItems: "baseline", gap: space[2] },
  option: { flexDirection: "row", alignItems: "center", gap: space[2] },
  swatch: { width: space[4], height: space[4], borderRadius: radius.tag, borderWidth: StyleSheet.hairlineWidth },
  close: { minHeight: space[10] + space[1], justifyContent: "center", paddingHorizontal: space[2] },
  body: { paddingHorizontal: SIDE, gap: space[6], paddingTop: space[1], paddingBottom: space[6] },
  photo: { borderRadius: radius.tile, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  counter: { marginTop: space[2] },
  facts: { borderBottomWidth: StyleSheet.hairlineWidth },
  fact: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: space[4],
    paddingVertical: space[4],
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  factValue: { flexShrink: 1, textAlign: "right" },
});
