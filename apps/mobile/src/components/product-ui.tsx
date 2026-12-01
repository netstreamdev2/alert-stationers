/** The product building blocks: picture, price pill, sticker tags and the shelf tile. */
import { formatRand, percentOff } from "@alert/core/money";
import type { PublicProduct } from "@alert/core/public";
import { Image } from "expo-image";
import { router } from "expo-router";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { imageUrl } from "@/lib/api";
import { displayPrice, photoOf, shortName, stockOf } from "@/lib/product";
import { categoryTint, control, icon, motion, radius, space, useColors, type Palette } from "@/theme";
import { PlusIcon } from "./icons";
import { Press } from "./press";
import { Text } from "./text";

export function tintOf(c: Palette, p: Pick<PublicProduct, "category">) {
  return c[categoryTint[p.category]];
}

/** The product photo, or its name set in the accent face until a photo exists. */
export function ProductImage({ product, src, inset = 0.12 }: { product: PublicProduct; src?: string | undefined; inset?: number }) {
  const path = src ?? photoOf(product);
  if (path) {
    return (
      <Image
        source={{ uri: imageUrl(path) }}
        style={[StyleSheet.absoluteFill, { margin: `${inset * 100}%` }]}
        contentFit="contain"
        transition={motion.duration.quick}
        cachePolicy="memory-disk"
        recyclingKey={path}
        accessible={false}
      />
    );
  }
  return (
    <View style={[StyleSheet.absoluteFill, styles.namePlate]} importantForAccessibility="no-hide-descendants">
      <Text accent size="heading" color="inkSoft" numberOfLines={3}>
        {shortName(product)}
      </Text>
    </View>
  );
}

/** A crisp rectangular sticker for product states (never a pill). */
export function Tag({ children, tone = "ink" }: { children: string; tone?: "ink" | "surface" }) {
  const c = useColors();
  return (
    <View style={[styles.tag, { backgroundColor: tone === "ink" ? c.ink : c.surface }]}>
      <Text size="micro" weight="bold" color={tone === "ink" ? "paper" : "muted"} maxFontSizeMultiplier={1.4}>
        {children}
      </Text>
    </View>
  );
}

/** The black price pill from the reference. */
export function PricePill({ product }: { product: PublicProduct }) {
  const c = useColors();
  const { now, was, from } = displayPrice(product);
  const spoken = `${from ? "From " : ""}${formatRand(now)}${was ? `, was ${formatRand(was)}` : ""}`;
  return (
    <View accessible accessibilityLabel={spoken} style={[styles.pill, { backgroundColor: c.ink }]}>
      {from ? (
        <Text size="body" weight="medium" color="contrastMuted" maxFontSizeMultiplier={1.4}>
          From
        </Text>
      ) : null}
      <Text size="body" weight="bold" color="paper" numeric maxFontSizeMultiplier={1.4}>
        {formatRand(now)}
      </Text>
      {was ? (
        <Text size="caption" weight="medium" color="contrastMuted" numeric strike maxFontSizeMultiplier={1.4}>
          {formatRand(was)}
        </Text>
      ) : null}
    </View>
  );
}

export function openProduct(slug: string) {
  router.push({ pathname: "/product/[slug]", params: { slug } });
}

/** The tile from the reference: tinted square, notched "+", brand · spec, name, price pill. */
export function ProductTile({ product, style }: { product: PublicProduct; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  const soldOut = stockOf(product) === 0;
  const discount = product.special ? percentOff(product.priceCents, product.special.priceCents) : 0;
  const spec = product.specs[0]?.value;

  return (
    <View style={style}>
      <Press
        accessibilityLabel={`${product.name}${soldOut ? ", sold out" : ""}`}
        accessibilityHint="Opens the product"
        onPress={() => openProduct(product.slug)}
        scaleTo={0.97}
      >
        <View style={[styles.square, { backgroundColor: tintOf(c, product) }]}>
          <ProductImage product={product} inset={0.13} />
          <View style={styles.tags}>
            {discount ? <Tag>{`${discount}% OFF`}</Tag> : null}
            {soldOut ? <Tag tone="surface">SOLD OUT</Tag> : null}
          </View>
        </View>
        <Text size="caption" color="muted" numberOfLines={1} style={{ marginTop: space[2] }}>
          {product.brand}
          {spec ? ` · ${spec}` : ""}
        </Text>
        <Text size="body" weight="bold" numberOfLines={1}>
          {product.name}
        </Text>
      </Press>
      <View style={{ marginTop: space[2] }}>
        <PricePill product={product} />
      </View>
      {!soldOut ? (
        <Press
          accessibilityLabel={product.options ? `Choose an option for ${product.name}` : `View ${product.name} to add it`}
          onPress={() => openProduct(product.slug)}
          style={[styles.notch, { backgroundColor: c.pinkTint, borderColor: c.paper }]}
          scaleTo={0.88}
        >
          <PlusIcon color={c.pink} size={icon.sm} strokeWidth={2.25} />
        </Press>
      ) : null}
    </View>
  );
}

export function SectionTitle({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={styles.sectionTitle}>
      <Text size="title" weight="bold" accessibilityRole="header">
        {title}
      </Text>
      {action && onAction ? (
        <Press accessibilityLabel={`${action}: ${title}`} onPress={onAction} scaleTo={0.96}>
          <Text size="body" weight="medium" color="muted">
            {action}
          </Text>
        </Press>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  namePlate: { justifyContent: "flex-end", padding: "10%" },
  tag: { borderRadius: radius.tag, paddingHorizontal: space[1] + space.half, paddingVertical: space.half },
  pill: {
    height: control.pill,
    borderRadius: radius.pill,
    paddingHorizontal: space[3],
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space[1] + space.half,
  },
  square: { aspectRatio: 1, borderRadius: radius.tile, overflow: "hidden" },
  tags: { position: "absolute", left: space[2] + space.half, top: space[2] + space.half, alignItems: "flex-start", gap: space[1] },
  notch: {
    position: "absolute",
    right: -(space[1] + space.half),
    top: -(space[1] + space.half),
    width: control.notch,
    height: control.notch,
    borderRadius: radius.pill,
    borderWidth: space[1] + 1,
    alignItems: "center",
    justifyContent: "center",
  },
  sectionTitle: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    paddingHorizontal: space[5],
  },
});
