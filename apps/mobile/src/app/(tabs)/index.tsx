import { formatRand } from "@alert/core/money";
import type { CategorySlug, PublicProduct } from "@alert/core/public";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useState } from "react";
import { FlatList, ScrollView, StyleSheet, View, useWindowDimensions, type ImageStyle, type ViewStyle } from "react-native";
import Animated, { Extrapolation, interpolate, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ErrorState, LoadingState, RoundButton } from "@/components/chrome";
import { Glass, GlassScreen } from "@/components/glass";
import { BellIcon, HeartIcon, PlusIcon, ScanIcon, SearchIcon } from "@/components/icons";
import { Countdown, PaperTexture, aislePattern } from "@/components/paper";
import { Press } from "@/components/press";
import { openProduct, ProductImage, ProductTile, SectionTitle, tintOf } from "@/components/product-ui";
import { useTabBarClearance } from "@/components/tab-bar";
import { TileGrid } from "@/components/tile-grid";
import { Text } from "@/components/text";
import { imageUrl } from "@/lib/api";
import { useAccount } from "@/lib/account";
import { useCatalogue, type Catalogue } from "@/lib/catalogue";
import { displayName, useProfile } from "@/lib/profile";
import { displayPrice, photoOf, shortName, stockOf } from "@/lib/product";
import { categoryTint, control, font, icon, radius, space, tracking, useColors, useShadow } from "@/theme";

const unique = (list: PublicProduct[]) => list.filter((p, i) => list.findIndex((q) => q.slug === p.slug) === i);

function Header() {
  const c = useColors();
  const { account } = useAccount();
  const profile = useProfile();
  const name = account ? displayName(profile.data?.fullName, account.email) : null;
  return (
    <View style={styles.headerInner}>
      <View style={styles.rowBetween}>
        <View style={styles.row}>
          <Image source={require("@/assets/brand/logo-badge.svg")} style={styles.logo} accessibilityLabel="Alert Stationers" accessible />
          {name ? (
            <Press accessibilityLabel={`Your account, ${name}`} onPress={() => router.navigate("/account")} scaleTo={0.97}>
              <Text size="title" weight="extrabold" display numberOfLines={1} style={styles.name}>
                {name}
              </Text>
            </Press>
          ) : (
            <Press accessibilityLabel="Sign in" onPress={() => router.push("/sign-in?next=/account")} scaleTo={0.97}>
              <Text size="label" weight="bold" color="pink">
                Sign in
              </Text>
            </Press>
          )}
        </View>
        <View style={styles.headerActions}>
          <RoundButton label="Wishlist" onPress={() => router.push("/wishlist")}>
            <HeartIcon color={c.ink} size={icon.md} />
          </RoundButton>
          <RoundButton label="Notifications" onPress={() => router.push("/notifications")}>
            <BellIcon color={c.ink} size={icon.md} />
          </RoundButton>
        </View>
      </View>
      <View style={[styles.search, { backgroundColor: c.surface, borderColor: c.line }]}>
        <Press accessibilityLabel="Search the shop" onPress={() => router.push("/search")} scaleTo={0.98} style={styles.searchHit}>
          <SearchIcon color={c.muted} size={icon.md} />
          <Text size="bodyLg" color="muted" numberOfLines={1} style={styles.flex}>
            Search pens, paper, lists…
          </Text>
        </Press>
        <Press accessibilityLabel="Scan a school list" onPress={() => router.push("/scan")} scaleTo={0.88} style={[styles.searchScan, { backgroundColor: c.ink }]}>
          <ScanIcon color={c.paper} size={icon.sm} />
        </Press>
      </View>
    </View>
  );
}

function Banners({ catalogue }: { catalogue: Catalogue }) {
  const c = useColors();
  const { width } = useWindowDimensions();
  const [active, setActive] = useState(0);
  const cardWidth = Math.round(width * 0.86);
  const backpack = photoOf(catalogue.bySlug.get("backpack-25l"));
  const planner = catalogue.bySlug.get("planner-2027-a5");

  const cards = [
    <View key="scan" style={[styles.banner, { width: cardWidth, backgroundColor: c.contrast }]}>
      <PaperTexture kind="ruled" light id="banner-scan" />
      <Text size="caption" weight="semibold" color="pinkBright" uppercase trackingEm={tracking.label}>
        Back to school 2027
      </Text>
      <Text size="hero" weight="extrabold" display color="onContrast" style={styles.bannerTitle}>
        Scan your{" "}
        <Text accent size="hero" color="pinkBright">
          school list.
        </Text>
      </Text>
      <Press accessibilityLabel="Scan your school list now" onPress={() => router.push("/scan")} haptic style={[styles.bannerButton, { backgroundColor: c.onContrast }]}>
        <ScanIcon color={c.contrast} size={icon.xs} />
        <Text size="body" weight="semibold" color="contrast">
          Scan now
        </Text>
      </Press>
      {backpack ? (
        <Image source={{ uri: imageUrl(backpack) }} style={styles.bannerArt} contentFit="contain" accessible={false} />
      ) : null}
    </View>,
    planner?.special?.endsAt ? (
      <Press
        key="planner"
        accessibilityLabel={`Planner deal: ${planner.name}, 20% off`}
        onPress={() => openProduct(planner.slug)}
        scaleTo={0.98}
        style={[styles.banner, { width: cardWidth, backgroundColor: c.brand }]}
      >
        <PaperTexture kind="ruled" light id="banner-planner" />
        <Text size="caption" weight="semibold" color="onBrand" uppercase trackingEm={tracking.label} style={styles.soft}>
          Planner deal
        </Text>
        <Text size="display" color="onBrand" style={styles.bannerBig}>
          −20%
        </Text>
        <Text size="bodyLg" weight="semibold" color="onBrand" numberOfLines={1}>
          {planner.name}
        </Text>
        <Countdown endsAt={planner.special.endsAt} size="small" weight="semibold" color="onBrand" style={styles.bannerCountdown} />
      </Press>
    ) : null,
  ].filter((card) => card !== null);

  return (
    <View>
      <ScrollView
        horizontal
        snapToInterval={cardWidth + space[3]}
        decelerationRate="fast"
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.rail}
        onMomentumScrollEnd={(e) => setActive(Math.round(e.nativeEvent.contentOffset.x / (cardWidth + space[3])))}
      >
        {cards}
      </ScrollView>
      <View style={styles.dots} importantForAccessibility="no-hide-descendants">
        {cards.map((card, i) => (
          <View key={card.key} style={[styles.dot, i === active ? { width: space[5], backgroundColor: c.ink } : { backgroundColor: c.lineStrong }]} />
        ))}
      </View>
    </View>
  );
}

/** Mismatched tile sizes: one tall, two short, one wide, two square. */
function AisleBento({ catalogue }: { catalogue: Catalogue }) {
  const c = useColors();
  const tile = (slug: CategorySlug, style: ViewStyle, art: ImageStyle) => {
    const category = catalogue.categories.find((cat) => cat.slug === slug);
    if (!category) return null;
    const products = catalogue.byCategory.get(slug) ?? [];
    const photo = products.map(photoOf).find(Boolean);
    return (
      <Press
        accessibilityLabel={`${category.name}, ${products.length} products`}
        onPress={() => router.push({ pathname: "/shop/[category]", params: { category: slug } })}
        scaleTo={0.98}
        style={[styles.aisle, { backgroundColor: c[categoryTint[slug]] }, style]}
      >
        <PaperTexture kind={aislePattern[slug]} id={`aisle-${slug}`} />
        <Text size="label" weight="bold">
          {category.name}
        </Text>
        <Text size="caption" color="muted">
          {products.length} products
        </Text>
        {photo ? (
          <Image source={{ uri: imageUrl(photo) }} style={[styles.aisleArt, art]} contentFit="contain" accessible={false} />
        ) : (
          <Text accent size="hero" color="inkSoft" style={styles.aisleWord}>
            {category.name.split(" ")[0]}
          </Text>
        )}
      </Press>
    );
  };

  return (
    <View style={styles.bento}>
      <View style={styles.row3}>
        {tile("school", { flex: 1, height: 264 }, { width: 152, height: 152, right: -16, bottom: -16, transform: [{ rotate: "6deg" }] })}
        <View style={[styles.flex, styles.col3]}>
          {tile("writing", { height: 126 }, { width: 88, height: 88, right: -12, bottom: -14, transform: [{ rotate: "24deg" }] })}
          {tile("art-craft", { height: 126 }, { width: 104, height: 104, right: -14, bottom: 2, transform: [{ rotate: "-6deg" }] })}
        </View>
      </View>
      {tile("office-filing", { height: 112 }, { width: 120, height: 120, right: 16, bottom: -12, transform: [{ rotate: "-4deg" }] })}
      <View style={styles.row3}>
        {tile("paper-books", { flex: 1, aspectRatio: 1 }, { width: 104, height: 104, right: -12, bottom: -6, transform: [{ rotate: "10deg" }] })}
        {tile("gifts-planners", { flex: 1, aspectRatio: 1 }, {})}
      </View>
    </View>
  );
}

function Rail({ products }: { products: PublicProduct[] }) {
  return (
    <FlatList
      horizontal
      data={products}
      keyExtractor={(p) => p.slug}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={[styles.rail, styles.railPad]}
      renderItem={({ item }) => <ProductTile product={item} style={styles.railTile} />}
    />
  );
}

/** The reference's "Spotlight": a big card with the product breaking out of the top. */
function Spotlight({ products }: { products: PublicProduct[] }) {
  const c = useColors();
  const shadow = useShadow();
  const { width } = useWindowDimensions();
  const cardWidth = Math.round(width * 0.78);
  return (
    <ScrollView
      horizontal
      snapToInterval={cardWidth + space[3]}
      decelerationRate="fast"
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={[styles.rail, styles.spotlightRail]}
    >
      {products.map((p) => {
        const { now, was } = displayPrice(p);
        return (
          <View key={p.slug} style={{ width: cardWidth }}>
            <Press accessibilityLabel={`${p.name}, ${formatRand(now)}`} onPress={() => openProduct(p.slug)} scaleTo={0.98} style={[styles.spotCard, { backgroundColor: tintOf(c, p) }]}>
              <Text size="title" weight="bold" numberOfLines={1}>
                {shortName(p)}
              </Text>
              <Text size="small" color="muted" numberOfLines={1}>
                {p.specs.map((s) => s.value).slice(0, 2).join(", ")}
              </Text>
              <Text size="lead" weight="bold" numeric style={styles.spotPrice}>
                {formatRand(now)}
                {was ? (
                  <Text size="body" weight="medium" color="muted" numeric>
                    {" "}
                    (was {formatRand(was)})
                  </Text>
                ) : null}
              </Text>
            </Press>
            <View style={styles.spotArt} pointerEvents="none">
              <ProductImage product={p} inset={0} />
            </View>
            {stockOf(p) > 0 ? (
              <Press accessibilityLabel={`View ${p.name} to add it`} onPress={() => openProduct(p.slug)} scaleTo={0.88} style={[styles.spotPlus, { backgroundColor: c.surface, boxShadow: shadow.soft }]}>
                <PlusIcon color={c.ink} size={icon.md} strokeWidth={2.25} />
              </Press>
            ) : null}
          </View>
        );
      })}
    </ScrollView>
  );
}

export default function Home() {
  const insets = useSafeAreaInsets();
  const clearance = useTabBarClearance();
  const catalogue = useCatalogue();
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.set(e.contentOffset.y);
  });
  // The header floats over the page; its glass fades in once content scrolls under it.
  const [headerHeight, setHeaderHeight] = useState(0);
  const backing = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.get(), [0, space[6]], [0, 1], Extrapolation.CLAMP),
  }));

  if (catalogue.isPending) return <LoadingState label="Loading the shop" />;
  if (catalogue.isError) return <ErrorState error={catalogue.error} onRetry={() => void catalogue.refetch()} />;

  const data = catalogue.data;
  const photographed = data.products.filter((p) => photoOf(p));
  const specials = data.products.filter((p) => p.special);
  const spotlight = unique([...photographed, ...data.products.filter((p) => p.tags.includes("bestseller"))]).slice(0, 5);
  const popular = unique([...photographed, ...data.products.filter((p) => p.tags.includes("school-list"))]).slice(0, 6);

  return (
    <GlassScreen
      overlay={
        <View style={styles.headerOverlay} onLayout={(e) => setHeaderHeight(e.nativeEvent.layout.height)}>
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, backing]}>
            <Glass style={StyleSheet.absoluteFill} />
          </Animated.View>
          <View style={{ paddingTop: insets.top + space[1] }}>
            <Header />
          </View>
        </View>
      }
    >
    <Animated.ScrollView
      onScroll={onScroll}
      scrollEventThrottle={16}
      contentContainerStyle={{ paddingTop: headerHeight, paddingBottom: clearance }}
      showsVerticalScrollIndicator={false}
    >

      <View style={styles.sectionFirst}>
        <Banners catalogue={data} />
      </View>

      <View style={styles.section}>
        <SectionTitle title="Shop by aisle" action="See all" onAction={() => router.navigate("/shop")} />
        <AisleBento catalogue={data} />
      </View>

      {specials.length ? (
        <View style={styles.section}>
          <SectionTitle title="On special" action="See more" onAction={() => router.navigate("/shop")} />
          <Rail products={specials} />
        </View>
      ) : null}

      <View style={styles.section}>
        <SectionTitle title="Spotlight" />
        <Spotlight products={spotlight} />
      </View>

      <View style={styles.section}>
        <SectionTitle title="Popular for school" />
        <TileGrid products={popular} />
      </View>
    </Animated.ScrollView>
    </GlassScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: space[3] },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  row3: { flexDirection: "row", gap: space[3] },
  col3: { gap: space[3] },
  soft: { opacity: 0.85 },

  name: { maxWidth: 170 },
  headerOverlay: { position: "absolute", top: 0, left: 0, right: 0 },
  headerActions: { flexDirection: "row", gap: space[2] },
  headerInner: { paddingHorizontal: space[5], paddingBottom: space[3] },
  logo: { width: control.round, height: control.round },
  search: {
    marginTop: space[4],
    height: control.field,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: space[4],
    paddingRight: space[1] + space.half,
  },
  searchHit: { flex: 1, flexDirection: "row", alignItems: "center", gap: space[3], alignSelf: "stretch" },
  searchScan: { width: 38, height: 38, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },

  sectionFirst: { marginTop: space[2] },
  section: { marginTop: space[8], gap: space[3] },
  rail: { paddingHorizontal: space[5], gap: space[3] },
  railPad: { paddingTop: space[2], paddingBottom: space[1] },
  railTile: { width: 156 },

  banner: { height: 172, borderRadius: radius.card, padding: space[5], overflow: "hidden" },
  bannerTitle: { marginTop: space[1] + space.half, maxWidth: 190 },
  bannerButton: {
    marginTop: space[3],
    height: control.pill,
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: space[1] + space.half,
    paddingHorizontal: space[4],
    borderRadius: radius.pill,
  },
  bannerArt: { position: "absolute", width: 160, height: 160, right: -12, bottom: -20, transform: [{ rotate: "8deg" }] },
  bannerBig: { fontFamily: font.extraboldItalic, marginTop: space[1] },
  bannerCountdown: { marginTop: space[2], opacity: 0.9 },
  dots: { flexDirection: "row", justifyContent: "center", gap: space[1] + space.half, marginTop: space[3] },
  dot: { height: space[1] + space.half, width: space[1] + space.half, borderRadius: radius.pill },

  bento: { paddingHorizontal: space[5], gap: space[3] },
  aisle: { borderRadius: radius.card - space[1], padding: space[4], overflow: "hidden" },
  aisleArt: { position: "absolute" },
  aisleWord: { position: "absolute", left: space[4], bottom: space[3] },

  spotlightRail: { paddingTop: space[10] },
  spotCard: { borderRadius: radius.sheet - space[1], paddingHorizontal: space[5], paddingBottom: space[5], paddingTop: 112 },
  spotArt: { position: "absolute", top: -36, alignSelf: "center", width: 168, height: 168 },
  spotPrice: { marginTop: space[2] },
  spotPlus: {
    position: "absolute",
    right: space[4],
    bottom: space[4],
    width: control.round - space[1],
    height: control.round - space[1],
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },

});
