import type { CategorySlug } from "@alert/core/public";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BagButton, ErrorState, LoadingState, ScreenHeader } from "@/components/chrome";
import { Press } from "@/components/press";
import { Text } from "@/components/text";
import { TileGrid } from "@/components/tile-grid";
import { useCatalogue } from "@/lib/catalogue";
import { control, radius, space, useColors } from "@/theme";

const RAIL_WIDTH = space[12];

/** An aisle: a vertical shelf rail on the left, brand chips, and the products. */
export default function Aisle() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { category: slug } = useLocalSearchParams<{ category: string }>();
  const catalogue = useCatalogue();
  const [shelf, setShelf] = useState<string | null>(null);
  const [brand, setBrand] = useState<string | null>(null);

  if (catalogue.isPending) return <LoadingState label="Loading the aisle" />;
  if (catalogue.isError) return <ErrorState error={catalogue.error} onRetry={() => void catalogue.refetch()} />;

  const category = catalogue.data.categories.find((c) => c.slug === slug);
  if (!category) {
    return (
      <View style={styles.screen}>
        <ScreenHeader title="Shop" back />
        <View style={styles.empty}>
          <Text size="heading" weight="extrabold" display align="center">
            That aisle isn’t here
          </Text>
          <Text size="bodyLg" color="muted" align="center">
            It may have moved. Head back to the shop to find what you need.
          </Text>
        </View>
      </View>
    );
  }

  const inAisle = catalogue.data.byCategory.get(category.slug as CategorySlug) ?? [];
  const shelves = category.subcategories.filter((s) => inAisle.some((p) => p.subcategory === s.slug));
  const brands = [...new Set(inAisle.filter((p) => !shelf || p.subcategory === shelf).map((p) => p.brand))].sort();
  const shown = inAisle.filter((p) => (!shelf || p.subcategory === shelf) && (!brand || p.brand === brand));

  return (
    <View style={styles.screen}>
      <ScreenHeader title={category.name} back right={<BagButton />} />
      <View style={styles.body}>
        <ScrollView style={{ width: RAIL_WIDTH }} contentContainerStyle={{ paddingBottom: insets.bottom + space[8] }} showsVerticalScrollIndicator={false}>
          {[{ slug: null, name: "All" }, ...shelves].map((s) => {
            const active = shelf === s.slug;
            return (
              <Press
                key={s.slug ?? "all"}
                accessibilityLabel={`${s.name} shelf`}
                accessibilityState={{ selected: active }}
                onPress={() => {
                  setShelf(s.slug);
                  setBrand(null);
                }}
                scaleTo={0.96}
                style={styles.shelf}
              >
                {active ? <View style={[styles.shelfMark, { backgroundColor: c.brand }]} /> : null}
                <View style={styles.shelfTurn}>
                  <Text size="body" weight={active ? "bold" : "medium"} color={active ? "ink" : "muted"} numberOfLines={1} maxFontSizeMultiplier={1.4}>
                    {s.name}
                  </Text>
                </View>
              </Press>
            );
          })}
        </ScrollView>

        <ScrollView style={styles.flex} contentContainerStyle={{ paddingRight: space[5], paddingBottom: insets.bottom + space[8] }} showsVerticalScrollIndicator={false}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} style={styles.chipRow}>
            {[null, ...brands].map((b) => {
              const active = brand === b;
              return (
                <Press
                  key={b ?? "all"}
                  accessibilityLabel={b ?? "All brands"}
                  accessibilityState={{ selected: active }}
                  onPress={() => setBrand(b)}
                  scaleTo={0.95}
                  style={[styles.chip, active ? { backgroundColor: c.ink } : { backgroundColor: c.surface, borderColor: c.line, borderWidth: StyleSheet.hairlineWidth }]}
                >
                  <Text size="body" weight="medium" color={active ? "paper" : "ink"} maxFontSizeMultiplier={1.4}>
                    {b ?? "All brands"}
                  </Text>
                </Press>
              );
            })}
          </ScrollView>
          <Text size="small" color="muted" style={styles.count} accessibilityLiveRegion="polite">
            {shown.length} {shown.length === 1 ? "product" : "products"}
          </Text>
          {shown.length ? (
            <TileGrid products={shown} available={width - RAIL_WIDTH - space[5]} />
          ) : (
            <Text size="bodyLg" color="muted" align="center" style={styles.none}>
              Nothing on this shelf from that brand.
            </Text>
          )}
        </ScrollView>
      </View>
    </View>
  );
}

const SHELF_HEIGHT = 112;

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  body: { flex: 1, flexDirection: "row" },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", padding: space[8], gap: space[2] },
  shelf: { height: SHELF_HEIGHT, alignItems: "center", justifyContent: "center" },
  shelfMark: { position: "absolute", left: 0, top: space[3], bottom: space[3], width: 3, borderTopRightRadius: radius.pill, borderBottomRightRadius: radius.pill },
  // Vertical text reading bottom to top, like a book spine.
  shelfTurn: { width: SHELF_HEIGHT - space[4], alignItems: "center", transform: [{ rotate: "-90deg" }] },
  chipRow: { marginRight: -space[5] },
  chips: { gap: space[2], paddingTop: space[2], paddingBottom: space[4], paddingRight: space[5] },
  chip: { height: control.pill, paddingHorizontal: space[4], borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  count: { paddingBottom: space[3] },
  none: { paddingVertical: space[10] },
});
