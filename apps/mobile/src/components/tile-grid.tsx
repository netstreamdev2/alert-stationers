import type { PublicProduct } from "@alert/core/public";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import { space } from "@/theme";
import { ProductTile } from "./product-ui";

const GAP = space[3] + space.half;

/** Two columns of tiles, sized exactly so a long name can never stretch the page. */
export function TileGrid({ products, available }: { products: PublicProduct[]; available?: number }) {
  const { width } = useWindowDimensions();
  const inner = available ?? width - space[5] * 2;
  const tileWidth = Math.floor((inner - GAP) / 2);
  return (
    <View style={[styles.grid, available === undefined && styles.inset]}>
      {products.map((p) => (
        <ProductTile key={p.slug} product={p} style={{ width: tileWidth }} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", columnGap: GAP, rowGap: space[6] },
  inset: { paddingHorizontal: space[5] },
});
