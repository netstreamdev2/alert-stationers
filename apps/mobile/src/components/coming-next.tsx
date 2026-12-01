import { router } from "expo-router";
import { StyleSheet, View } from "react-native";
import { Button, Label } from "./chrome";
import { Text } from "./text";
import { space } from "@/theme";

/**
 * Stands in for a screen that isn't built yet, and says so plainly. It never pretends
 * a feature works. Remove each use as its screen is built.
 */
export function ComingNext({ label, title, body }: { label: string; title: string; body: string }) {
  return (
    <View style={styles.wrap}>
      <Label>{label}</Label>
      <Text size="hero" weight="extrabold" display accessibilityRole="header">
        {title}
      </Text>
      <Text size="bodyLg" color="muted">
        {body}
      </Text>
      <View style={styles.action}>
        <Button label="Browse the shop" tone="quiet" onPress={() => router.navigate("/shop")} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, justifyContent: "center", paddingHorizontal: space[6], gap: space[3] },
  action: { marginTop: space[4], alignItems: "flex-start" },
});
