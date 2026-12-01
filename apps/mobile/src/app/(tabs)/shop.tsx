import { Image } from "expo-image";
import { router } from "expo-router";
import { ScrollView, StyleSheet, View } from "react-native";
import { BagButton, ErrorState, LoadingState, ScreenHeader } from "@/components/chrome";
import { ChevronRightIcon } from "@/components/icons";
import { PaperTexture, aislePattern } from "@/components/paper";
import { Press } from "@/components/press";
import { useTabBarClearance } from "@/components/tab-bar";
import { Text } from "@/components/text";
import { imageUrl } from "@/lib/api";
import { useCatalogue } from "@/lib/catalogue";
import { photoOf } from "@/lib/product";
import { categoryTint, icon, radius, space, useColors } from "@/theme";

/** Every aisle, with a picture where one exists. */
export default function Shop() {
  const c = useColors();
  const clearance = useTabBarClearance();
  const catalogue = useCatalogue();

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Shop" right={<BagButton />} />
      {catalogue.isPending ? (
        <LoadingState label="Loading aisles" />
      ) : catalogue.isError ? (
        <ErrorState error={catalogue.error} onRetry={() => void catalogue.refetch()} />
      ) : (
        <ScrollView contentContainerStyle={[styles.list, { paddingBottom: clearance }]} showsVerticalScrollIndicator={false}>
          {catalogue.data.categories.map((category) => {
            const products = catalogue.data.byCategory.get(category.slug) ?? [];
            const photo = products.map(photoOf).find(Boolean);
            return (
              <Press
                key={category.slug}
                accessibilityLabel={`${category.name}, ${products.length} products. ${category.blurb}`}
                onPress={() => router.push({ pathname: "/shop/[category]", params: { category: category.slug } })}
                scaleTo={0.98}
                style={[styles.row, { backgroundColor: c[categoryTint[category.slug]] }]}
              >
                <PaperTexture kind={aislePattern[category.slug]} id={`shop-${category.slug}`} />
                <View style={styles.flex}>
                  <Text size="lead" weight="bold">
                    {category.name}
                  </Text>
                  <Text size="small" color="muted" numberOfLines={1}>
                    {category.blurb}
                  </Text>
                </View>
                {photo ? <Image source={{ uri: imageUrl(photo) }} style={styles.photo} contentFit="contain" accessible={false} /> : null}
                <ChevronRightIcon color={c.muted} size={icon.md} />
              </Press>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  list: { paddingHorizontal: space[5], gap: space[3] },
  row: {
    minHeight: 96,
    borderRadius: radius.tile,
    paddingHorizontal: space[5],
    paddingVertical: space[3],
    flexDirection: "row",
    alignItems: "center",
    gap: space[4],
    overflow: "hidden",
  },
  photo: { width: 80, height: 80 },
});
