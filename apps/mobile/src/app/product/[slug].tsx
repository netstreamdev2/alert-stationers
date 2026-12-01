import { formatRand, percentOff } from "@alert/core/money";
import { unitPriceCents } from "@alert/core/pricing";
import type { PublicProduct } from "@alert/core/public";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import Animated, { FadeIn, useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ADD_BAR_SPACE, AddBar } from "@/components/add-bar";
import { GlassScreen } from "@/components/glass";
import { BackButton, BagButton, ErrorState, Label, LoadingState, ScreenHeader } from "@/components/chrome";
import { CheckIcon, PulseIcon } from "@/components/icons";
import { Countdown } from "@/components/paper";
import { Press } from "@/components/press";
import { ProductImage, Tag, tintOf } from "@/components/product-ui";
import { Text } from "@/components/text";
import { useCatalogue } from "@/lib/catalogue";
import { stockLabel } from "@/lib/product";
import { control, icon, motion, radius, space, useColors } from "@/theme";

const HERO_HEIGHT = 400;

function OptionPicker({ product, selected, onSelect }: { product: PublicProduct; selected: string | undefined; onSelect: (key: string) => void }) {
  const c = useColors();
  const options = product.options;
  if (!options) return null;
  return (
    <View style={styles.block}>
      <Text size="body" weight="semibold">
        {options.kind === "colour" ? "Colour" : "Pack size"}
      </Text>
      <View style={styles.options} accessibilityRole="radiogroup">
        {options.values.map((o) => {
          const active = o.key === selected;
          const soldOut = o.stock === 0;
          return (
            <Press
              key={o.key}
              accessibilityRole="radio"
              accessibilityLabel={`${o.label}${soldOut ? ", sold out" : ""}`}
              accessibilityState={{ selected: active }}
              onPress={() => onSelect(o.key)}
              haptic
              scaleTo={0.95}
              style={[
                styles.option,
                { borderColor: active ? c.ink : c.line, backgroundColor: c.surface, opacity: soldOut ? 0.5 : 1 },
                active && styles.optionActive,
              ]}
            >
              {o.swatch ? <View style={[styles.swatch, { backgroundColor: o.swatch, borderColor: c.lineStrong }]} /> : null}
              <Text size="body" weight={active ? "bold" : "medium"} strike={soldOut}>
                {o.label}
              </Text>
              {active ? <CheckIcon color={c.ink} size={icon.xs} strokeWidth={2.25} /> : null}
            </Press>
          );
        })}
      </View>
    </View>
  );
}

export default function ProductScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const catalogue = useCatalogue();
  const product = catalogue.data?.bySlug.get(slug);
  const values = product?.options?.values ?? [];
  const [picked, setPicked] = useState<string | undefined>();
  const optionKey = picked ?? (values.find((o) => o.stock > 0) ?? values[0])?.key;

  if (catalogue.isPending) return <LoadingState label="Loading the product" />;
  if (catalogue.isError) return <ErrorState error={catalogue.error} onRetry={() => void catalogue.refetch()} />;
  if (!product) {
    return (
      <View style={styles.screen}>
        <ScreenHeader title="Product" back />
        <View style={styles.missing}>
          <Text size="heading" weight="extrabold" display align="center">
            We can’t find that product
          </Text>
          <Text size="bodyLg" color="muted" align="center">
            It may have sold out for good or been renamed.
          </Text>
        </View>
      </View>
    );
  }

  const option = values.find((o) => o.key === optionKey);
  const stock = option ? option.stock : (product.stock ?? 0);
  const unit = unitPriceCents(product, optionKey);
  const discount = product.special ? percentOff(product.priceCents, product.special.priceCents) : 0;
  // A chosen option only ever shows its own photo.
  const image = option ? option.image : product.image;
  const availability = stockLabel(stock);

  return (
    <GlassScreen
      overlay={
        <>
          <AddBar product={product} optionKey={optionKey} stock={stock} unitCents={unit} />
          <View style={[styles.topBar, { top: insets.top + space[1] }]} pointerEvents="box-none">
            <BackButton frosted />
            <BagButton frosted />
          </View>
        </>
      }
    >
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + ADD_BAR_SPACE + space[6] }} showsVerticalScrollIndicator={false}>
        <View style={[styles.hero, { backgroundColor: tintOf(c, product), paddingTop: insets.top }]}>
          <Animated.View key={image ?? optionKey ?? "none"} entering={reduceMotion ? undefined : FadeIn.duration(motion.duration.base)} style={styles.heroImage}>
            <ProductImage product={product} src={image} inset={0.06} />
          </Animated.View>
          {discount ? (
            <View style={styles.heroTag}>
              <Tag>{`−${discount}%`}</Tag>
            </View>
          ) : null}
        </View>

        <View style={[styles.sheet, { backgroundColor: c.paper }]}>
          <Text size="caption" weight="semibold" color="muted" uppercase trackingEm={0.1}>
            {product.brand}
          </Text>
          <Text size="hero" weight="extrabold" display accessibilityRole="header" style={styles.name}>
            {product.name}
          </Text>

          <View style={styles.priceRow}>
            <Text size="heading" weight="bold" numeric color={product.special ? "pink" : "ink"}>
              {formatRand(unit)}
            </Text>
            {product.special ? (
              <Text size="bodyLg" color="muted" numeric strike accessibilityLabel={`was ${formatRand(product.priceCents)}`}>
                {formatRand(product.priceCents)}
              </Text>
            ) : null}
          </View>
          {product.special?.endsAt ? <Countdown endsAt={product.special.endsAt} size="small" weight="semibold" color="pink" /> : null}
          {product.bulk && !product.special ? (
            <Text size="small" weight="medium" color="pink">
              {formatRand(product.bulk.priceCents)} each for {product.bulk.minQty}+
            </Text>
          ) : null}

          <View style={styles.stock} accessible accessibilityLabel={availability.text}>
            <PulseIcon color={c[availability.tone]} size={icon.xs} strokeWidth={2} />
            <Text size="body" weight="semibold" color={availability.tone}>
              {availability.text}
            </Text>
          </View>

          <OptionPicker product={product} selected={optionKey} onSelect={setPicked} />

          <View style={styles.block}>
            <Label>About this</Label>
            <Text size="bodyLg" color="inkSoft" style={styles.description}>
              {product.description}
            </Text>
          </View>

          {product.specs.length ? (
            <View style={styles.block}>
              <Label>Details</Label>
              <View>
                {product.specs.map((s) => (
                  <View key={s.label} style={[styles.spec, { borderBottomColor: c.line }]}>
                    <Text size="body" color="muted">
                      {s.label}
                    </Text>
                    <Text size="body" weight="semibold" align="right" style={styles.specValue}>
                      {s.value}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          ) : null}
        </View>
      </ScrollView>
    </GlassScreen>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  missing: { flex: 1, alignItems: "center", justifyContent: "center", padding: space[8], gap: space[2] },
  hero: { height: HERO_HEIGHT },
  heroImage: { position: "absolute", left: space[8], right: space[8], top: space[16] + space[4], bottom: space[6] },
  heroTag: { position: "absolute", left: space[5], bottom: space[8] },
  topBar: { position: "absolute", left: space[5], right: space[5], flexDirection: "row", justifyContent: "space-between" },
  sheet: { marginTop: -space[5], borderTopLeftRadius: radius.sheet - space[1], borderTopRightRadius: radius.sheet - space[1], paddingHorizontal: space[5], paddingTop: space[6], gap: space[1] },
  name: { marginTop: space[1] },
  priceRow: { flexDirection: "row", alignItems: "baseline", gap: space[2], marginTop: space[2] },
  stock: { flexDirection: "row", alignItems: "center", gap: space[1] + space.half, marginTop: space[3] },
  block: { marginTop: space[6], gap: space[3] },
  options: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  option: {
    minHeight: control.round,
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: space[4],
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
  },
  optionActive: { borderWidth: 2 },
  swatch: { width: space[4] + space.half, height: space[4] + space.half, borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth },
  description: { lineHeight: 22 },
  spec: { flexDirection: "row", justifyContent: "space-between", gap: space[4], paddingVertical: space[3], borderBottomWidth: StyleSheet.hairlineWidth },
  specValue: { flex: 1 },
});
