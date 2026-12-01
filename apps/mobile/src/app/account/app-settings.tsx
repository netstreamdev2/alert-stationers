import Constants from "expo-constants";
import * as Device from "expo-device";
import { ScrollView, StyleSheet, View, useColorScheme } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GlassCard, MenuGroup, MenuRow } from "@/components/account-ui";
import { Label, ScreenHeader } from "@/components/chrome";
import { BellIcon } from "@/components/icons";
import { Text } from "@/components/text";
import { API_ORIGIN } from "@/lib/api";
import { alpha, space, useColors } from "@/theme";

function Fact({ label, value, last }: { label: string; value: string; last?: boolean }) {
  const c = useColors();
  return (
    <View style={[styles.fact, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: alpha(c.ink, 0.1) }]}>
      <Text size="body" color="muted">
        {label}
      </Text>
      <Text size="body" weight="semibold" align="right" style={styles.flex}>
        {value}
      </Text>
    </View>
  );
}

export default function AppSettings() {
  const insets = useSafeAreaInsets();
  const scheme = useColorScheme();

  return (
    <View style={styles.screen}>
      <ScreenHeader title="App settings" back />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space[10] }]}>
        <MenuGroup title="Notifications">
          <MenuRow Icon={BellIcon} label="Order updates" detail="Paid, packed, ready or on the way" status="Soon" />
          <MenuRow Icon={BellIcon} label="Back in stock and specials" detail="Only the ones you ask for" status="Soon" last />
        </MenuGroup>

        <View style={styles.group}>
          <Label>Appearance</Label>
          <GlassCard>
            <Text size="label" weight="semibold">
              Follows your phone
            </Text>
            <Text size="small" color="muted">{`Light and dark mode switch with your phone's setting. It's ${scheme === "dark" ? "dark" : "light"} right now.`}</Text>
          </GlassCard>
        </View>

        <View style={styles.group}>
          <Label>About</Label>
          <GlassCard padded={false}>
            <Fact label="Version" value={Constants.expoConfig?.version ?? "dev"} />
            <Fact label="Device" value={[Device.manufacturer, Device.modelName].filter(Boolean).join(" ") || "Unknown"} />
            <Fact label="System" value={`${Device.osName ?? ""} ${Device.osVersion ?? ""}`.trim() || "Unknown"} />
            <Fact label="Connected to" value={__DEV__ ? "Development server" : new URL(API_ORIGIN).host} last />
          </GlassCard>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1, gap: space.half },
  content: { paddingHorizontal: space[5], gap: space[5] },
  group: { gap: space[3] },
  fact: { flexDirection: "row", gap: space[4], paddingHorizontal: space[5], paddingVertical: space[4] },
});
