import { formatRand } from "@alert/core/money";
import type { ItemDetails } from "@alert/core/orders";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import Animated, { SlideInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "@/components/chrome";
import { drawerStyles as styles, Fact, Photos } from "@/components/item-drawer";
import { Press } from "@/components/press";
import { Text } from "@/components/text";
import { imageUrl } from "@/lib/api";
import { alpha, motion, space, useColors } from "@/theme";

export interface DrawerItem {
  /** Small pink line above the name: "Not found", "Instead, we can send". */
  eyebrow: string;
  name: string;
  /** Asset path saved with the order, for when the catalogue no longer has the item. */
  image?: string;
  priceCents?: number;
  /** A short line under the price: "R12.00 difference goes to your wallet". */
  note?: string;
  details?: ItemDetails;
}

/**
 * A closer look at an item, in a drawer from the bottom: every photo, what it is, its specs and
 * description. Nothing here leads out of the order. An optional button acts on it ("Choose this one").
 */
export function DetailsDrawer({
  item,
  action,
  onClose,
}: {
  item: DrawerItem | null;
  action?: { label: string; onPress: () => void };
  onClose: () => void;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const d = item?.details;
  const paths = d && d.images.length > 0 ? d.images : item?.image ? [item.image] : [];
  const images = paths.filter((p) => p.startsWith("/")).map(imageUrl);
  return (
    <Modal visible={item !== null} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Pressable accessibilityLabel="Close" style={[StyleSheet.absoluteFill, { backgroundColor: alpha(c.ink, 0.45) }]} onPress={onClose} />
      {item ? (
        <Animated.View
          entering={SlideInDown.duration(motion.duration.base)}
          style={[styles.sheet, { backgroundColor: c.paper, paddingBottom: insets.bottom + space[4] }]}
          accessibilityViewIsModal
        >
          <View style={[styles.handle, { backgroundColor: c.lineStrong }]} />
          <View style={styles.head}>
            <View style={styles.flex}>
              <Text size="caption" weight="extrabold" color="pink" uppercase trackingEm={0.12}>
                {d?.brand ? `${item.eyebrow} · ${d.brand}` : item.eyebrow}
              </Text>
              <Text size="heading" weight="extrabold" display accessibilityRole="header">
                {item.name}
              </Text>
              {d?.option ? (
                <View style={styles.option}>
                  {d.swatch ? <View style={[styles.swatch, { backgroundColor: d.swatch, borderColor: c.line }]} /> : null}
                  <Text size="label" weight="semibold" color="inkSoft">
                    {d.option}
                  </Text>
                </View>
              ) : null}
            </View>
            <Press accessibilityLabel="Close" onPress={onClose} style={styles.close}>
              <Text size="label" weight="bold" color="inkSoft">
                Close
              </Text>
            </Press>
          </View>

          <ScrollView contentContainerStyle={styles.body}>
            <Photos images={images} name={item.name} />

            {item.priceCents !== undefined ? (
              <View style={local.price}>
                <Text size="hero" weight="extrabold" display numeric>
                  {formatRand(item.priceCents)}
                </Text>
                {item.note ? (
                  <Text size="body" color="inkSoft">
                    {item.note}
                  </Text>
                ) : null}
              </View>
            ) : null}

            {d?.description ? (
              <Text size="bodyLg" color="inkSoft">
                {d.description}
              </Text>
            ) : null}

            {d && (d.specs.length > 0 || d.weightGrams || d.dimensions) ? (
              <View style={[styles.facts, { borderColor: c.line }]}>
                {d.specs.map((s) => (
                  <Fact key={s.label} label={s.label} value={s.value} />
                ))}
                {d.dimensions ? <Fact label="Size" value={d.dimensions} /> : null}
                {d.weightGrams ? (
                  <Fact label="Weight" value={d.weightGrams >= 1000 ? `${d.weightGrams / 1000} kg` : `${d.weightGrams} g`} />
                ) : null}
              </View>
            ) : null}

            {action ? <Button label={action.label} onPress={action.onPress} /> : null}
          </ScrollView>
        </Animated.View>
      ) : null}
    </Modal>
  );
}

const local = StyleSheet.create({
  price: { gap: space.half },
});
