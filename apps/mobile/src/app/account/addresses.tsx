import { StyleSheet, View } from "react-native";
import { ComingScreen } from "@/components/account-ui";
import { MapPinIcon } from "@/components/icons";
import { Text } from "@/components/text";
import { alpha, icon, radius, space, useColors } from "@/theme";

export default function Addresses() {
  const c = useColors();
  return (
    <ComingScreen
      title="Address book"
      eyebrow="Delivery"
      heading="Your addresses,"
      accent="ready at checkout."
      body="Save home, school and work, choose a default, and pick one in a tap when you check out. The same list on the website and in the app."
      points={["Addresses you use at checkout can be saved here with one tap.", "Collect-in-store orders never need an address."]}
    >
      <View style={[styles.placeholder, { borderColor: alpha(c.ink, 0.18) }]}>
        <MapPinIcon color={c.muted} size={icon.lg} />
        <Text size="label" weight="bold" color="muted">
          Your first address
        </Text>
        <Text size="small" color="muted" align="center">
          It will appear here once address saving is switched on.
        </Text>
      </View>
    </ComingScreen>
  );
}

const styles = StyleSheet.create({
  placeholder: {
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderRadius: radius.card,
    padding: space[6],
    alignItems: "center",
    gap: space[2],
  },
});
