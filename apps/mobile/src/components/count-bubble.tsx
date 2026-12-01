import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { radius, space, useColors } from "@/theme";
import { Text } from "./text";

/** The bag's unit count on its icon, as on the website: a number, never a bare dot. */
export function CountBubble({ count, style }: { count: number; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  if (count <= 0) return null;
  return (
    <View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={[styles.bubble, { backgroundColor: c.brand, borderColor: c.paper }, style]}>
      <Text size="micro" weight="bold" color="onBrand" numeric>
        {count > 99 ? "99+" : String(count)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  bubble: {
    position: "absolute",
    top: -space.half,
    right: -space.half,
    minWidth: space[5],
    height: space[5],
    paddingHorizontal: space[1],
    borderRadius: radius.pill,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
});
