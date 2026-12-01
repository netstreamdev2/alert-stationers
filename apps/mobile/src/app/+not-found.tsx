import { View } from "react-native";
import { Button, ScreenHeader } from "@/components/chrome";
import { Text } from "@/components/text";
import { router } from "expo-router";
import { space } from "@/theme";

export default function NotFound() {
  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title="" back />
      <View style={{ flex: 1, justifyContent: "center", padding: space[8], gap: space[3] }}>
        <Text size="hero" weight="extrabold" display accessibilityRole="header">
          This page isn’t here
        </Text>
        <Text size="bodyLg" color="muted">
          The link may be old. Everything else is just where you left it.
        </Text>
        <View style={{ marginTop: space[4], alignItems: "flex-start" }}>
          <Button label="Go to the shop" onPress={() => router.replace("/")} />
        </View>
      </View>
    </View>
  );
}
